# haze test page: builder's values

This page tests the haze (Phase 4 Task 26: `PaintOptions.air`, the haze in the shade pass) and the `haze` law
(src/checks/laws/haze.ts). It tests the engine and a law, not a look, and is not held to a pass on every check. The
gate's relight group (`gate test/pages/haze --checks relight`) reads the haze law, which bar.json lists, and the relief
law, which the matte declares; relief fails here by design (the section "Relief fails here by design"). Every value
below was chosen before any check read this page. None was changed after a reading. Do not copy them into a bar.

- The camera (cited): test/pages/camera/scene.js `STEEP`, `{ kind: "perspective", eye: [0, -0.68944, 0.65786], target:
  [0, -0.13743, 0], up: [0, 0, 1], fovY: 40 }`, the camera every law page under a camera shares (its criterion is in
  test/pages/camera-lamp/notes.md: 20 to 60 degrees from the sheet's normal down the middle column, rows at sheet y
  -0.45 and 0.45). The haze law needs no lower camera: it reads distances, and STEEP's span the sheet from 0.70 to 1.50
  short sides (computed below). The frame holds no horizon; the haze law reads the sky's colour from the page's
  tokens, not from the frame, so it needs no visible sky. Its part (c) tips this camera up by itself (haze.ts
  `HAZE_PITCH`, 20 degrees), and that frame does show the horizon.
- The ground (builder): one flat field covering the whole sheet, whose shade chunk only defines `PK_FIELD_UNBOUNDED`
  (test/pages/camera/scene.js's plane), so under a perspective camera its stripes run on past the sheet's far edge to
  the horizon (a long ground; the law reads the pixels past the sheet too, since the field is unbounded, `__paint.unbounded()`). Flat, so each stripe has one normal and one
  colour before the haze: the key is directional, the ambient even, the sky's fill depends on the normal alone, and the
  matte has no specular term (shade.ts `matBase`: spec 0). So within a stripe only the haze changes a pixel's colour,
  which is what the law's per-slot fit needs.
- The stripes (builder): four slots split at sheet x -0.19, 0 and 0.19 short sides, so each stripe runs along the
  view's depth, away from the eye. Why 0.19: STEEP's bottom row meets the sheet over x -0.38 to 0.38
  (test/pages/camera-lamp/notes.md), so the two inner stripes are 0.19 wide there and every stripe reaches the frame's
  bottom row. Tones (ramp positions) 0, 0.25, 0.75 and 1, each `materials.matte({ tone })`: the ground stop, the ink
  stop and two between. Tone 0.5 is left out because the sky's horizon sits on the accent's stop (0.5), and a stripe
  that close to the haze's colour has little distance to it to fade through.
- The air (builder): `{ density: 0.0025, metres: 400 }`, density x metres = 1 per short side. Why: over STEEP's
  distances on the sheet (0.70 to 1.50 short sides, below) the share kept, exp(-d), runs from 0.50 to 0.22: mid-range,
  so both the surface and the haze's light are in every pixel's colour and ln |C - H| stays well above the half-float
  read's rounding (about 5e-4 of C). The metres, 400, is the probe value Task 26 part A used (task-26a-report.md);
  the density sets the product.
- Detail 0 (builder, bar.json and the paint call): the matte's fine colour variation (materials/matte.ts: up to
  uDetail x 0.05 of the way toward the next ramp stop, in noise) would be per-pixel scatter in a stripe's colour, and
  so in the fit. At detail 0 a stripe is one colour.
- The lights (cited): test/pages/sky's, which are test/pages/rig's key direction and kelvin: `lights.key({ dir: [-0.6,
  0.55, 0.65], level: 0.5, kelvin: 4500 })`, `lights.ambient(0.15)`, `lights.sky({ level: 0.95, zenith: 1, horizon:
  0.5 })`. Their reasons are in test/pages/sky/notes.md.
- The tokens (cited): test/pages/rig's, light and dark (rig's notes), as test/pages/sky uses: the sky's zenith on the
  ink token's stop, its horizon on the accent's. So the law's (b1) swap is the ink and accent tokens.
- `?camera=ortho` draws the same call through the ortho camera, where every pixel is the same distance away.
- Seeds 1 to 3 (bar.json). Nothing on the page takes a seed but the matte's detail noise, which detail 0 turns off, so
  the seeds look alike.

## The camera's geometry, computed before any reading

Computed with `cameraRay` and `hitPlane` (src/engine/camera.ts) at 960 x 600 over every second pixel, on the sheet only
(|x| under 0.8, |y| under 0.5), for the four stripes (scratch script, not kept):

- Under STEEP: the outer stripes read distances 0.726 to 1.498, the inner ones 0.700 to 1.328.
- The misfit a line fit of distance on row has (sqrt(1 - r^2), haze.ts `lineFit`), per stripe from left to right:
  under STEEP 0.309, 0.266, 0.266, 0.309; under STEEP tipped up 20 degrees (HAZE_PITCH) 0.319, 0.177, 0.177, 0.318.
- What that means for the law (sheet pixels only, as first computed): an honest haze reads about these misfits against the row, so its row fit in (c)
  reads about 0.18 or more. With the pixels past the sheet read as well (Task 2c fix round 1) the honest row fit reads 0.4083 (light and dark), over that. A haze whose ln |C - H| were a line in the row would read about them against distance, and
  (a) would catch it under STEEP before (c) could. So the planted fault haze-screen-gradient reads distance through
  the camera the page was painted with instead: under STEEP it is the honest haze, and only after (c)'s tip does its
  haze stay on the screen while the distances move.
- (b1)'s floor, `HAZE_MIN_SHARE` 0.02 (builder, haze.ts): the least mean haze share the page's air must predict over
  the farthest tenth for (b1) to divide by it. This page predicts about 0.73 there (1 - exp(-d) at d 1.3 or more).

## Relief fails here by design

`materials.matte` declares the relief law, and the sheet is flat, so the relief law fails on this page (as on
test/pages/sky, whose notes record the owner's decision for that page). This page tests the haze law alone; a raised
ground would give each stripe many normals and many colours before the haze, which the haze law's per-slot fit
cannot read.

The owner decided (2026-11-29) to record this, not to change the page. The decision is scoped to this page, as the
sky and sun-glint pages' are; it is not a rule for other test pages.
