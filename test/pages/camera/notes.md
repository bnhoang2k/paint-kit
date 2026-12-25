# camera test page: builder's values

The perspective camera's test page (Phase 4 Task 22). It tests the camera, not a look. Every value below was chosen
before any check read this page. None was changed after a reading. Do not copy them into a bar.

- Tokens: test/pages/shadow.html's, light and dark.
- Card (builder): shadow.html's raised card made larger, 1.1 x 0.64 short-side units with 0.03 corners, centred, raised
  0.02 with a rim over its outer 0.01, on the bare ground (coverage 0 outside it), so its four edges are coverage edges
  that row (b) can measure.
- Strip (builder): slot 1 where |x| < 0.48 and |y| < 0.035, across the card's middle along x, so the highlight can run
  along it as the eye moves in x (row (c)).
- Materials: paper at tone 0.5 (the ramp's middle stop, the card's relief: the bar's `relief` law) and sheen at tone 0.5
  with roughness 0.05 and anisotropy 0.1 (builder): a polished strip, so its highlight is a narrow glint. Sheen draws the
  round Blinn-Phong lobe at anisotropy 0, whose widest exponent (128, shade.ts `specLobe`) still spreads the glint over
  about half the strip under this camera; any anisotropy above 0 takes the Ward lobe, whose width is the roughness, and
  0.1 is a small one (the lobe's widths along and across the grain differ by under a fifth).
- Key `dir [0, 1, 0.6]` (builder): from behind the card, 31 degrees up, the mirror of the view from the default eye
  over the strip's centre, so the glint sits on the strip. Level 0.9 and kelvin 4500 (builder): a bright neutral key.
  Ambient 0.2 (shadow.html's).
- Camera (builder): `eye [0, -1, 0.6]`, `target [0, 0, 0]`, `up [0, 0, 1]`, `fovY 50`: above the card's near edge,
  looking down its length at 31 degrees, so the whole card is in the 960 x 600 frame (its near edge spans about 790 px,
  its far edge about 490 px) and no horizon is in view.
- `plane=1` (builder): a flat sheet covering the whole sheet with a shade chunk that only defines PK_FIELD_UNBOUNDED,
  so the alpha of the linear read shows the horizon (row (g)). No kit field defines it yet (Task 28 does for water).
- `part=` (builder): one line of HTML text for fields.text; `follow: 0.3` on the key (a pointer-following light,
  surface.ts `followsPointer`); `tilt: { max: 20, drive: "pointer" }` with `pointer.ease` 0.25 (bar 06's ease; a
  pointer-driven tilt needs an ease under 1).
- Detail 0.5 (the default), seeds 1 to 3 (bar.json).
- The scene lives once in `scene.js` (the card, the strip, the materials, the key, the camera): index.html, its fault
  copies and test/pages/host/scenes.js `camera` build it, and the rows read its sizes from it.

## Relief reads thin here

Since Task 25, relief reads only the pixels whose ray meets the sheet under a perspective camera. On this page that pass
is thin. Readings (gate, `--checks relight`, seeds 1 / 2 / 3): light 0.0132 / 0.0134 / 0.0146, dark 0.0275 / 0.0278 /
0.0306, against `relight.reliefDiff` 0.013 (1.015 to 1.12 times on light). Before the mask, light read 0.0061 over the
whole frame and failed; nothing recorded it. The owner decided (2026-11-28) to record the thin pass: this page tests the
camera, not relief. No page value changes.

## Test-side values (builder)

The rows' own numbers, in test/pages/camera/camera.test.ts, test/pages/host/camera.test.ts and test/unit/camera.test.ts.
Each was chosen before any frame was read. None was changed after a reading.

- `LOW` camera (rows (d), (g)): `eye [0, -1.2, 0.3]`, `target [0, 0.3, 0]`, `up [0, 0, 1]`, `fovY 45`. Low over the
  plane and looking along it, so about a quarter of the frame is above the horizon and the rows can read both sides.
- `WHOLE` camera (row (g)'s width read): the default camera with its eye moved back along its line of sight to
  `[0, -2, 1.2]`, twice the distance. Chosen from `sheetToPixel` alone (no frame read) so the whole card, clipped to the
  sheet, is in view at all three sizes, the narrowest 600 px wide.
- Row (g)'s sizes: 960 x 600 (the page's), 600 x 900 (portrait) and 1280 x 480 (wide). Any three aspects either side
  of 1 would do.
- Row (c): 48 bins of 0.02 short-side units along the strip (wider than a strip pixel's footprint, so every bin holds
  pixels), and a margin of two sheet texels (2 / 600) at the strip's edge, where its slot is read bilinearly. The two
  eyes at x = -0.3 and 0.3 (`[+-0.3, -1, 0.6]`): either side of the card's axis, so the predicted peaks fall either
  side of the strip's middle.
- Row (h) cameras: straight down `eye [0, 0, 1.5]` to the origin, `up [0, 1, 0]`; straight up `eye [0, 0, 0.5]` to
  `[0, 0, 2]`, `up [0, 1, 0]`; along the plane `eye [0, -1.2, 0.25]` to `[0, 1, 0.25]`, `up [0, 0, 1]`; each `fovY 50`.
  The three directions Review Focus 5 names.
- Host row (h) cameras: below the plane looking down (`eye [0, -1, -0.4]` to `[0, 0, -1]`), below it looking up
  (`eye [0, -1, -0.4]` to the origin), on it looking along it (`eye [0, -1, 0]` to `[0, 1, 0]`), each with the default
  camera's up and `fovY`; and the default camera above a surface turned over (`FLIPPED`, 180 degrees about x), so the
  eye is behind it. The four ways a host eye can be at or behind the plane.
- Host rows (e2) and (i): `MOVED`, turned 30 degrees about z, tipped 20 about x, then moved to `(0.4, -0.3, 0.2)`. Any
  rigid motion that moves the card in the frame would do.
- Unit row "a moved, turned and scaled model": turned 35 degrees about z and 25 about x, scaled 1.5 along the sheet's x
  and 0.8 along its y, moved to `(0.4, -0.3, 0.2)`. Any invertible affine map that moves, turns and scales would do.
- Unit rows on float32: the near-singular model scales all three axes by 1e-40 (its determinant, 1e-120, is not 0 in
  float64, and its inverse, 1e40, is over float32's largest finite value, about 3.4e38); the infinite-far and
  orthographic projections use near 0.1, and the finite-far control and the orthographic one far 100 (any finite
  near and far would do).
