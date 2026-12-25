# level-zero lab page: builder's values

This page tests that a light at level 0 declares nothing. It tests the gate, not a look, and is not held to a
pass on every check. Every value below was chosen before any check read this page. None was changed after a
reading. Do not copy them into a bar.

- Key direction `[-0.5, 0.6, 0.62]` (builder): a key from the upper left, higher than it is wide, a common
  desk-light angle, so the paper's relief throws a short shade. Same direction as the views page's key.
- Key shadow `{ soft: 0.5 }` (builder): the key declares the shadow law, which nothing else on the page
  declares, so `__paint.laws()` lists `shadow` only while the key is on. Half a short-side unit of penumbra per
  unit of height is a soft but visible edge. Chosen before any reading.
- Key level, default view `0` (builder): the point of the page. The key is off, so it declares nothing and
  relief must read the lamp.
- Key level, `lit` view `0.5` (builder, set by `?key=0.5`): a key that is on, below a flat sheet's full level
  so the paper does not clip.
- Lamp place, aim, cone and soft edge (`at [0.5, 0.76, 0.2]`, `aim [0.5, 0.3, 0]`, cone 62, soft 22), level
  0.1 light paper and 0.2 dark paper, 5000 K: bar 01's numbers, from `bars/01-lamp-on-paper/notes.md`. Reason: a
  lit lamp that already passed the gate, so a relief reading here comes from the level-0 rule and not a weak lamp.
- Ambient `0.06` (builder): bar 01's low room light, so the lamp is the light that shows the relief.
- Paper relief: `materials.paper()` and `fields.sheet({ warp: 0.4 })` at detail 0.6, the views page's values
  (builder): the sheet has relief at detail 0, so the page takes light.
