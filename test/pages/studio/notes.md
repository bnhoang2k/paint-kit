# studio test page: builder's values

This page tests `lights.studio` (Phase 4 Task 31): where a panel shows in a still pool, that a panel's token reaches its
reflection, the studio's option checks, and the mirror law on a second surround. It tests the light, not a look, and is
not held to a pass on every check. Every value below was written here before any check or test read this page, and
none was changed after a reading. Do not copy them into a bar.

- The pool, palette, floor and up are test/pages/pool-mirror's, so the mirror law reads the same water: a still pool
  `fields.water({ waves: 6, speed: 0, depth: 0, floor: 1.0 })` (its normal is the sheet's, only the tilt turns it),
  the ground token's tone from a 1 x 1 picture, the field's ior 1.33 (f0 0.0201), the palette `--ground`, `--ink`,
  `--accent` as pool-mirror's, and `up: [0, 0.98481, 0.17365]` (80 degrees from the sheet's normal toward +y): the law
  turns the surface by `setTilt([0, b])` for b = 0 to 80, the mirror direction is (0, sin 2b, cos 2b), and its cosine to
  up runs 0.17 to 1 over those tilts, so every tilt's mirror direction stays above the horizon (driver's ruling 10).
- `tilt: { max: 20, drive: "none" }` (the plan's): the page tilts only through setTilt. The law and the tests set the
  tilt directly (setTilt takes any tilt to 89 degrees), so `max` bounds only a pointer the page does not use.
- `distance: 1` (builder): the panels sit one short side from the sheet's centre. Under the ortho camera a flat mirror
  shows panel centre C at q = C - (C.z / r.z) r, so at tilt b the spot moves by C.z tan 2b along -y: about 0.54 short
  sides at 15 degrees for the hue panel. At distance 1 both the head-on spot and the 15 degree spot sit well inside the
  sheet (below).
- The walls: `walls: 1` (the ink token's stop) at `level: 2.5` (builder). The walls must sit on a token other than the
  hue panel's, so a swap of the two reaches the reflection (the law's (c), driver's ruling 6). Level 2.5: the ink
  token's linear luminance is about 0.13 in the light scheme, so the walls read about 0.33, as bright as pool-mirror's
  sky toward its horizon (about 0.4): at the tilts where no panel is mirrored the law reads the walls alone, and that
  keeps the reflection as large against one 8-bit step as pool-mirror's. Still "dark walls" against the panels (below,
  about 20 times brighter).
- Panel 0, the hue panel (builder): `dir: [-0.25, 0.25, 0.93541]` (unit: 0.0625 + 0.0625 + 0.875 = 1), `size: [20, 14]`
  degrees, `hue: 0.5` (the accent token's stop), `level: 4.8` (12 / 2.5, see Units). Head-on its centre shows at q = (-0.25, 0.25), frame px
  (330, 150) of 960 x 600; at a 15 degree tilt (mirror direction (0, 0.5, 0.866)) at q = (-0.25, -0.29), px (330, 474).
  Its half-extents on the face are tan 10 = 0.176 and tan 7 = 0.123 short sides, about 106 x 74 px head-on, so its image
  stays inside the frame at both tilts. Its direction's cosine to up is 0.41: above the horizon. Level 12: the accent's
  linear luminance is about 0.58, so the panel reads about 7, and its head-on reflection (f0 0.0201) about 0.14 linear
  over a floor of about 0.16 (below): about 0.3, under the finish's knee (0.8 linear, driver's ruling 10).
- Panel 1, a kelvin panel (builder): `dir: [0.5, 0.3, 0.81240]` (unit: 0.25 + 0.09 + 0.66 = 1), `size: [16, 16]`,
  `kelvin: 5000`, `level: 2.4` (6 / 2.5), so the page carries both kinds of colour. Head-on at q = (0.5, 0.3), px (780, 120), 450 px
  from panel 0's spot, so row (a)'s window round panel 0 never holds it. A 5000 K light of luminance about 1 at level 6:
  its head-on reflection about 0.12 linear, under the knee with the floor.
- The soft edge: the studio's own, one degree seen from the sheet's centre (lights/studio.ts `STUDIO_EDGE_DEG`), 0.0175
  short sides at distance 1, about 10 px here.
- `lights.ambient(0.2)` (builder): a plain light whose diffuse does not change with the tilt (pool-mirror's reason), at
  0.2 so the floor reads about 0.16 linear in the light scheme: low enough that the floor plus a panel's head-on
  reflection stays under the knee, and lit, so the law's (b) has a floor to show a residual on.
- The studio's fill and mirror stay at their default 1; the law and row (a) switch them per frame.
- Row (a)'s reading (builder): the reflection alone (the studio at `fill: 0` minus `fill: 0, mirror: 0`) in Rec. 709
  linear luminance, in a 401 x 401 px window centred on `panelPixel`'s prediction; its centroid over the window's pixels
  above half the window's peak. The window's half-width, 200 px, holds the panel's image (106 x 74 px head-on, about
  106 x 90 px at 15 degrees) and never panel 1's.
- Row (c)'s reading (builder): the reflection alone, mean over a disc of radius 10 px at panel 0's head-on pixel (well
  inside its 106 x 74 px image, so only the panel is mirrored there), before and after the accent and ink tokens are
  swapped through setPalette; the move in OKLab (a / L, b / L) toward the panel's new colour, along that colour's own
  change, as the mirror law's (c) reads its move.

## Units (fix round 1)

The studio's `level` now scales the whole room, panels included, so `setLight(i, { level: 0 })` switches it off like
every light. A panel's `level` is therefore relative to the studio's: its radiance is its colour x its `level` x the
studio's `level`. The page's panel levels were re-expressed as old level / studio level (12 / 2.5 = 4.8 and 6 / 2.5 =
2.4), so each panel's radiance is the same number as before. This is a change of units, not a new value: the walls
(level 2.5, ramp stop 1), the panel sizes, directions and distance are untouched, and the panel text above still reads
"about 7" and "about 1 at level 6" in radiance. The page's frames, light and dark, seeds 1 to 3, were compared before and
after the change (the fix report holds the difference).
