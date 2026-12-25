# headroom lab page: builder's values

This page tests the `headroom` law: in the linear output a light's level doubles the light it adds with no ceiling,
light above white reads above 1.0, and the display frame is the linear frame put through the finish. It tests the
law, not a look, and is not held to a pass on every check. Every value below was chosen before any check read this
page. None was changed after a reading. Do not copy them into a bar.

- Key level `4` (the plan's value, Task 16: "a key that the page declares at level 4"): four times white, so the
  light runs past 1.0 in the linear output.
- Matte tone `0.5`, the page's one accent, `oklch(0.86 0.04 80)` in both schemes (builder): the law's (b) asks that
  light above white reads above 1.0, so the surface must return more than a quarter of a level-4 key. A pale tone
  (about 0.64 linear) does that in both schemes; the dark scheme's ground (oklch 0.27, about 0.02 linear) would return
  about 0.1 and read a correct, dim light. The ground and ink tokens are the level-zero page's, unchanged.
- Key direction `[-0.5, 0.6, 0.62]` and kelvin 5000 (builder, from test/pages/level-zero): a key from the upper left,
  so the sheet's folds spread the light it adds over a range of values on both sides of 1.0.
- Sheet `fields.sheet({ warp: 0.4 })` at detail 0.6 (builder, from test/pages/level-zero): relief, so lit pixels
  differ.
- Ambient `0.06` (builder, from test/pages/level-zero): a low room light, so the frame with the key at level 0 is not
  black and the law's "on minus level 0" subtracts a real frame.
- No shadow, no halftone screen: the law needs neither, and the screen would make the display frame differ from the
  linear frame's finish off full coverage.
