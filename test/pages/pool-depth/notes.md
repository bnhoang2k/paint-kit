# pool-depth test page: builder's values

This page tests the absorb law (`materials.water`'s `absorb`, Beer-Lambert with pure water's coefficients). It tests a
law, not a look, and is not held to a pass on every check. Every value below was chosen before any check read this
page, and none was changed after a reading. Do not copy them into a bar.

- The pool: `fields.water({ waves: 6, speed: 0, depth: 0, floor: 1.0, metres: 3 })`. `waves` 6 and `floor` 1.0 are
  the water page's and bar 05's (test/pages/water.html, bars/05-pool-light). Rate 0 and wave height 0 (builder): a
  still pool, so the eye meets the floor straight down and the path through the water is the field's depth down and
  back (`waterPathMetres`, 2 x depth x metres), which is the depth `__paint.fields()` reports. Part A's handoff asks
  for a still pool for a clean reading.
- `metres: 3` (builder): one short side is 3 m, so the floor runs 0.3 m to 3 m deep, a pool with a diving end. Part A
  advised 2 to 4 m per short side so red stays readable at the deep end: at 3 m red keeps exp(-2 x 3 x 0.2665) = 20%
  of its light 1 short side down, green 71%, blue 94%.
- The slope: a rise map whose red runs from 1 at the left edge to 0 at the right, `height` 0.9 (builder), so the
  depth runs 0.1 to 1.0 short sides along x. A pool's shallow end still holds water; the law's (b) reads the lines at
  no depth, so the shallow end need not reach 0.
- One floor tone (builder): ramp position 0.5 (red code 128), the accent, from a 1 x 1 picture as bar 05's floor.
- `--accent oklch(0.8 0.03 220)` in both schemes (builder): a pale blue-grey pool tile with all three channels well
  lit, about 0.51 linear luminance, so the lit floor sits under the finish's shoulder (0.8 linear) at the ambient
  below, and the deep end keeps red near 0.1 linear, far over the 8-bit floor. The same tone in both schemes so the
  law reads the same floor in light and dark. Light `--ground oklch(0.96 0.015 220)`, `--ink oklch(0.3 0.05 240)`; dark
  `--ground oklch(0.25 0.03 240)`, `--ink oklch(0.92 0.02 210)` (builder; the page has no text, and the floor uses the
  accent only).
- `absorb: { pull: 0, pullTarget: "ground" }` (builder): no pull, the raw physics. A full pull toward a warm ground can
  make blue fall faster than red (part A's handoff), and the law's (a) reads red falling fastest; the target is unused
  at pull 0.
- Lights: `lights.ambient(1.0)`, bar 05's ambient level (bars/05-pool-light/notes.md, "Light split"). No key (builder):
  a still surface draws no caustic lines, and the absorb law needs no light's move.
- Detail 0.5 (the default), seeds 1 to 3 (bar.json). The pool is still and the floor plain, so the seeds look alike.
