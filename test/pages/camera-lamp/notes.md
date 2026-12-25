# camera-lamp test page: builder's values

Tests the falloff law under a perspective camera (Phase 4 Task 23, row (a)). It tests a law, not a look. Every value
below was chosen before any check read this page; none was changed after a reading. Do not copy them into a bar.

- The paint call is test/pages/lights.html's with its glow taken out (so the page declares falloff and relief, not
  tint): the sheet (warp 0.5), matte, the lamp `at [0.4, 0.1, 0.9]`, `aim [0.42, 0.45, 0]`, cone 20, soft 6, level 1.1,
  kelvin 3000, and ambient 0.12. Its tokens are lights.html's.
- The camera (builder, Task 23 round 2; chosen once for every law page under a camera from a geometric criterion
  stated before any reading, and never changed after one): `STEEP` in test/pages/camera/scene.js, `{ kind:
  "perspective", eye: [0, -0.68944, 0.65786], target: [0, -0.13743, 0], up: [0, 0, 1], fovY: 40 }`.
  - The criterion (the driver's ruling): down the frame's middle column, the view angle from the sheet's normal runs
    from about 20 degrees at the frame's near (bottom) edge to at least 60 at its far (top) edge, with the lamp's pool,
    the shadow and the mirror's column inside the frame. It replaces round 1's mild camera (24 degrees off straight
    down, 4 to 44 degrees down the middle column), under which a law that ignores the camera still passed.
  - Why 60 (cited: Schlick 1994, F = f0 + (1 - f0)(1 - cos t)^5, src/engine/glsl/fresnel.ts `schlick`): at 60 degrees
    (1 - cos t)^5 = 0.5^5 = 0.03125, so for water's f0 0.0201 (n 1.33) F is 0.0507, 2.52 times its head-on value
    (at 40 degrees, 1.03 times). So a mirror reading that holds the view head-on misreads the far rows. The same
    foreshortening makes page fractions and frame pixels disagree for the falloff ring, the shadow march and the tint
    region.
  - How the numbers follow: a pinhole camera with no roll, pitched 40 degrees off straight down with fovY 40, sees
    40 - 20 = 20 degrees at its bottom row and 40 + 20 = 60 at its top row, down the middle column. Its height H and
    place y_e put those rows on the sheet at y -0.45 and 0.45 (the frame centred on the sheet, 0.05 short sides of sheet
    beyond each row, so the whole middle column shows the sheet): y_e + H tan 20 = -0.45 and y_e + H tan 60 = 0.45, so
    H = 0.9 / (tan 60 - tan 20) = 0.65786, y_e = -0.68944, and the target is the centre ray's hit, y_e + H tan 40 =
    -0.13743 (5 decimals; camera.ts `cameraRay` and `hitPlane` at 960 x 600 read the rows at 20.000 and 60.000
    degrees, the frame's corners up to 64).
  - In frame (computed from the camera's maths, not read from a page): all 24 points of test/pages/lights.html's lamp's
    20-degree cone ring (lamp.ts `lampRingPoint` every 15 degrees, through `sheetToPixel`); test/pages/shadow.html's
    card corners, raised, and moved 3 x its lift along the key's shadow direction; and the sheet across the whole frame
    (the top row meets it over x -0.72 to 0.72, the bottom row over -0.38 to 0.38; its half width is 0.8). Out of
    frame: the sheet's near band, y under -0.45, which test/pages/camera-off aims into.
  - `?camera=ortho` draws the same call through the ortho camera.
