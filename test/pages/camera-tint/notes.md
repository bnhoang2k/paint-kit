# camera-tint test page: builder's values

Tests the tint law under a perspective camera (Phase 4 Task 23 round 2, row (f)): its region (inside 0.6 x the glow's
radius, beyond 1.2 x it) is read by each pixel's distance on the sheet from the glow, through the camera. It tests a
law, not a look. Every value below was chosen before any check read this page; none was changed after a reading. Do
not copy them into a bar.

- The paint call is test/pages/lights.html's with its lamp taken out (so the page declares tint and relief, not
  falloff, as test/pages/camera-lamp took the glow out): the sheet (warp 0.5), matte, the glow (radius 0.2, level 0.9,
  hues "accents"), and ambient 0.12. Its tokens are lights.html's. With no key or lamp, relief reads partial ("no key
  or lamp light to move"), as on the glow-only glimmer pages; the page tests tint.
- The glow's `at` (builder, from the camera's maths only): `[0.5, 0.63743]`, the page point the frame's centre ray
  meets (sheet point [0, -0.13743], the camera's target; it draws at frame pixel [480, 300]). lights.html's own glow,
  at sheet point [-0.56, -0.3], is outside this camera's frame (the frame there spans about x -0.44 to 0.44). The
  circle 1.2 x its radius round it is in frame (its points at 0, 90, 180 and 270 degrees draw at x 250 to 710, y 150
  to 515, camera.ts `sheetToPixel`), so both regions are read.
- The camera (builder, Task 23 round 2): `STEEP` in test/pages/camera/scene.js, `{ kind: "perspective", eye:
  [0, -0.68944, 0.65786], target: [0, -0.13743, 0], up: [0, 0, 1], fovY: 40 }`, chosen once for every law page under a
  camera from a geometric criterion stated before any reading (20 degrees off the sheet's normal at the frame's near
  row, 60 at its far row). The criterion, the Schlick numbers and the derivation are written once, in
  test/pages/camera-lamp/notes.md. `?camera=ortho` draws the same call through the ortho camera.
