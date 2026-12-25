# camera-mirror test page: builder's values

Tests the mirror law's reading under a perspective camera (Phase 4 Task 23, row (d)). Every value below was chosen
before any check read this page; none was changed after a reading.

- The paint call is test/pages/pool-mirror's (the still pool, the one floor tone, its tokens, `up`, the sky and
  ambient 0.5; notes there) with the tilt option taken out and the camera added: the view now turns along the frame's
  columns, not by a tilt. Its `up` (80 degrees from the sheet's normal toward +y) keeps every pixel's mirror direction
  above the sky's horizon under this camera (the camera looks toward +y, so each mirror direction has +y and +z).
- The mirror law's bands (`CAMERA_BANDS`, 5, builder in src/checks/laws/mirror.ts): as many as the ortho reading's tilts.
- The camera (builder, Task 23 round 2): `STEEP` in test/pages/camera/scene.js, `{ kind: "perspective", eye:
  [0, -0.68944, 0.65786], target: [0, -0.13743, 0], up: [0, 0, 1], fovY: 40 }`, chosen once for every law page under a
  camera from a geometric criterion stated before any reading (20 degrees off the sheet's normal at the frame's near
  row, 60 at its far row). The criterion, the Schlick numbers and the derivation are written once, in
  test/pages/camera-lamp/notes.md. `?camera=ortho` draws the same call through the ortho camera.
