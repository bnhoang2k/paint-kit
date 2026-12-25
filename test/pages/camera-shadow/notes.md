# camera-shadow test page: builder's values

Tests the shadow law under a perspective camera (Phase 4 Task 23, row (b)). Every value below was chosen before any
check read this page; none was changed after a reading.

- The paint call is test/pages/shadow.html's, query cases included (its key `dir [-0.6, 0.55, 0.65]` casts the raised
  card's shadow, `shadow: { soft: 0.8 }`; the card 0.5 x 0.3 raised 0.03; sheet warp 0.4; matte and paper; ambient
  0.2), with the camera added. The brief names test/pages/lights-shadow.html's call, but that page reads partial at
  the ortho camera (its high lamp blocks nothing: test/pages/shadow.test.ts row 5), so the shadow law could not pass
  on it under any camera. shadow.html's call is the page the shadow law passes on at the ortho camera.
  The driver accepted this choice (Task 23 round 2), with no change.
- The camera (builder, Task 23 round 2): `STEEP` in test/pages/camera/scene.js, `{ kind: "perspective", eye:
  [0, -0.68944, 0.65786], target: [0, -0.13743, 0], up: [0, 0, 1], fovY: 40 }`, chosen once for every law page under a
  camera from a geometric criterion stated before any reading (20 degrees off the sheet's normal at the frame's near
  row, 60 at its far row). The criterion, the Schlick numbers and the derivation are written once, in
  test/pages/camera-lamp/notes.md. `?camera=ortho` draws the same call through the ortho camera.
- `?near=1` (builder, Task 23 fix round 1, row (b4), from the camera's maths only): the card's centre moves from y 0.06
  to y -0.33, so the card spans sheet y -0.48 to -0.18 and its near edge, with the shadow the key casts beyond it (the
  key's dir has +y, so the shadow falls toward -y), lies in the near band STEEP leaves out of frame (the frame's bottom
  row sees y -0.45). The shadow law then reads partial and names the camera: part of the shadow its march predicts is
  not in the frame.
- Row (b2) predicts the shadow's side from the shadow oracle's centroids (its shadow's and its raised region's), not
  from its extent. The driver confirmed this (fix round 1): the side the law measures, `shadow.side.k`, is a step
  between those two centroids, so the prediction is the same quantity.
