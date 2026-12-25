# sky test page: builder's values

This page tests the visible sky (Phase 4 Task 24: `lights.sky` emits where a ray misses the sheet's plane) and the
`sky` law. It tests the engine and a law, not a look, and is not held to a pass on every check. The gate's relight
group (`gate test/pages/sky --checks relight`) reads the sky law, which bar.json lists, and the relief law, which the
key declares. The sky law passes. The relief law fails by design (the section "Relief fails here by design").
Every value below was chosen before any check read this page. None was changed after a
reading. Do not copy them into a bar.

- The camera (builder, from a geometric criterion stated before any reading): `{ kind: "perspective", eye:
  [0, -0.72596, 0.13211], target: [0, 0, 0], up: [0, 0, 1], fovY: 40 }`.
  - Why not Task 23's `STEEP` (test/pages/camera/scene.js): its far (top) row is 60 degrees from the sheet's normal,
    so its frame holds no horizon (90 degrees), and this page needs rays that miss the plane.
  - The criterion: fovY 40 (STEEP's); the horizon a quarter of the frame's height from its top, so a quarter of the
    frame is sky; down the middle column, the bottom row meets the sheet's near edge (y -0.5) and the middle row the
    sheet's centre (y 0), so the sheet fills the lower half and the bare ground beyond its far edge shows as a band
    under the horizon.
  - The derivation: the horizon at ndc y 0.5 puts the centre ray tan p = 0.5 tan 20 = 0.181985 below the horizontal
    (p = 10.315 degrees); the bottom row is then p + 20 = 30.315 degrees below it (tan 0.584683). With the eye at
    height h, the middle row meets the plane h / 0.181985 ahead and the bottom row h / 0.584683 ahead; their gap is the
    sheet's half, 0.5, so h = 0.132113, the eye's y is -h / 0.181985 = -0.725957, and the target is the sheet's
    centre.
  - Computed with `cameraRay` and `sheetToPixel` (src/engine/camera.ts) at 960 x 600, before any page reading: the
    first row whose middle ray meets the plane is 150 (a quarter of 600); the sheet's far edge (y 0.5) draws at row 240
    and its near edge (y -0.5) at the bottom row; the middle column is sheet x 0 at every row.
- The pool (builder): `fields.water({ waves: 6, speed: 0, depth: 0, floor: 1.0 })`, test/pages/pool-mirror's still
  pool (rate 0 and wave height 0, so its normal is the sheet's), with `materials.water({ under })` over one floor tone
  (ramp position 0, the ground token, from a 1 x 1 picture, pool-mirror's). It covers a box on the sheet, slot 1:
  x 0 to 0.7, y -0.45 to 0.45 short-side units. The sheet is 1.6 x 1 at 960 x 600, so the box is inside it: the water's
  shade chunk does not define `PK_FIELD_UNBOUNDED` (Task 28), so the water ends at the sheet's edge. Its left edge is
  sheet x 0, which this camera draws down the frame's middle column, so the pool is the lower frame's right half.
- The matte ground (builder): `materials.matte({ tone: 0 })` on slot 0, the rest of the sheet (the lower frame's left
  half), at the ground token's tone. It reflects nothing (matte sets no mirror share), so it shows the sky as fill only.
- The halftone screen of `?screen=1` (builder): test/pages/halftone-lit's `{ cell: 8, angle: 45, ground: 1 }`, on every
  slot. Only the screen row reads it: the screen prints on the sheet and never on the visible sky.
- The lights (builder):
  - The key: test/pages/rig's direction `[-0.6, 0.55, 0.65]` and kelvin 4500, at level 0.5, with no shadow. The sky
    law's (b) moves the key's and the ambient's levels, so the page has both.
  - `lights.ambient(0.15)`: the plain light the planted fault `sky-albedo` (Task 24 part B) lights a painted sky with.
  - The levels 0.5 and 0.15 are set from arithmetic, not a reading: a flat face's light is the key's 0.5 x 0.625 (its
    direction's z over its length) = 0.31, plus the ambient's 0.15, plus the sky's fill on a face along up (about 0.23
    in the light scheme from the tokens' stops: H + (2 / 3)(Z - H) at level 0.95). The sum 0.69 times the ground
    token's linear lightness (about 0.8) is about 0.55, under the finish's knee (0.8), so the display is still linear
    on the matte.
  - The sky: test/pages/rig's, `lights.sky({ level: 0.95, zenith: 1, horizon: 0.5 })` (its notes have the level's
    reason), listed last.
- The tokens (builder): test/pages/rig's, light and dark (rig's notes): the zenith on the ink token's stop, the horizon
  on the accent's.
- `?camera=ortho` draws the same call through the ortho camera, where no ray misses the plane.
- Detail 0.5 (the default), seeds 1 to 3 (bar.json). The pool is still and the floor plain, so the seeds look alike.

## Relief fails here by design

The owner decided on 2026-11-28 to record that relief fails here. This page tests the sky law alone. `lights.key`
declares the relief law, and the law fails on this page because of the page's build, not the camera: a still pool
covers about 40% of the sheet and moving the key barely changes it, and the key is mild (level 0.5, kelvin 4500)
under an ambient light (0.15) and the sky's fill. The sheet is flat, as in the sky law's first page (Task 24 part B). The readings that led
here, against the bound `relight.reliefDiff` (0.013), all failing:

- Fix round 1, a builder swell (0.02 high, on the matte's far part), through the gate: light 0.0004, dark 0.0002 at
  seeds 1 to 3. Over the pixels whose ray meets the sheet only: light 0.00071, dark 0.00054 to 0.00055.
- Fix round 2, headroom's matte warp 0.4 over the whole matte, through the gate: light 0.0048 / 0.0049 / 0.0060, dark
  0.0026 / 0.0026 / 0.0031 (seeds 1 to 3). Over the sheet only: light 0.00788 / 0.00788 / 0.00969, dark 0.00601 /
  0.00603 / 0.00741. With the ortho camera, where the sheet fills the frame: light 0.00711 / 0.00683 / 0.00676, dark
  0.00793 / 0.00760 / 0.00755.
- So no camera is the cause: the sheet-only and ortho readings are still under the bound. Making the page pass needs
  a stronger relief, a stronger key or a smaller pool, chosen after a reading. The gate on this page reads the sky
  law (it passes) and the relief law (it fails). The readings are in the Phase 4 build ledger.

## Row values (test/pages/sky/sky.test.ts)

- Sample columns (builder): 240, 480 and 720, a quarter, a half and three quarters across, for the rows that read along
  a column.
- The patches (builder, from the camera's geometry above): the sky patch is rows 20 to 120, columns 380 to 580 (above
  row 150, all sky); the matte patch is rows 400 to 500, columns 300 to 420 (left of the middle column, below the far
  edge's row 240: matte); the pool patch is rows 400 to 500, columns 540 to 660 (right of the middle column, and inside
  the box's near edge y -0.45, which draws below row 500 there: water). The rows check each patch pixel's hit against its region, two sheet texels in.
- The bare-ground rows (builder): 160 to 230 down the middle column, between the horizon (150) and the far edge (240).
