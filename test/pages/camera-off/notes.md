# camera-off test page: builder's values

Tests that the falloff law reads partial, naming the camera, when the lamp's aim is on the sheet but out of the
camera's frame (Phase 4 Task 23, row (c)). Every value below was chosen before any check read this page.

- test/pages/camera-lamp's call with the lamp moved (builder, from the camera's maths only): `at [0.5, 0.75, 0.9]`,
  `aim [0.5, 0.96, 0]`. The aim is sheet y = -0.46, on the sheet (its near edge is -0.5) and inside the near band the
  camera leaves out of frame (the frame's bottom row sees sheet y -0.45; the aim draws at frame row 613 of 600,
  camera.ts `sheetToPixel`). Kept from round 1: it is still in the near band under the steep camera.
- The camera (builder, Task 23 round 2): `STEEP` in test/pages/camera/scene.js, `{ kind: "perspective", eye:
  [0, -0.68944, 0.65786], target: [0, -0.13743, 0], up: [0, 0, 1], fovY: 40 }`, chosen once for every law page under a
  camera from a geometric criterion stated before any reading (20 degrees off the sheet's normal at the frame's near
  row, 60 at its far row). The criterion, the Schlick numbers and the derivation are written once, in
  test/pages/camera-lamp/notes.md. `?camera=ortho` draws the same call through the ortho camera.
