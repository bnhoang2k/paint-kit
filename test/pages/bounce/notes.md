# bounce test page: builder's values

This page tests the bounce law (`lights.key`'s `bounce` option, the light the ground returns). It tests a law, not a
look, and is not held to a pass on every check. Every value below was chosen before any check read this page. None was
changed after a reading. Do not copy them into a bar.

- `up: [0, 1, 0]`: the spec's test page for the bounce, "a wall above a lit floor" (spec, "The bounce"). The wall is the
  sheet; the floor is below the frame, and the bare-ground strip along the bottom (below q.y = -0.36, builder) shows the
  floor's colour beyond the wall's foot.
- Ribs (builder): a raised cosine 0.02 short-side units deep every 0.1, running across the wall. Its steepest slope is
  0.02 x pi / 0.1 = 0.63, so faces turn up to 32 degrees up and down from the wall's normal: the law's (c) needs faces
  over a spread of `1 - n.up`, and faces turned down toward the floor are the ones the bounce lights most. 0.02 sits
  under the 8-bit sheet's height range (0.0625).
- `fields.sheet({ warp: 0.4 })`: test/pages/rig's sheet (builder there), for fine relief under the ribs.
- `materials.matte({ tone: 0.5 })` (builder): plain diffuse, so the only micro relief is the sheet's; tone 0.5 is the one
  accent, so the wall's colour is not the floor's (the ground token) and the floor's colour on the wall shows.
- Key level 0.8 and kelvin 4500: test/pages/rig's (the deck's key level, and a warm key).
- Key direction `[-0.35, 0.55, 0.75]` (builder): from above, in front and to the left, so it lights the floor below
  (dot(l, up) = 0.55) and grazes the ribs.
- `bounce: { level: 1 }`: the term is the key's light on the floor times the floor's albedo (the ground token) times the
  face's view factor of the floor, `(1 - n.up) / 2`. For a floor that runs on past the frame, that is all the light the
  floor returns, so the share is 1. A real room's floor is finite and the share would be less.
- Tokens (builder): light `--ground oklch(0.86 0.07 70)` (a sand floor), `--accent oklch(0.82 0.03 230)` (a cool pale
  plaster), `--ink oklch(0.35 0.03 250)` (no text on the page); dark `--ground oklch(0.55 0.07 60)`,
  `--accent oklch(0.62 0.03 230)`, `--ink oklch(0.9 0.02 80)`. A warm floor beside a cool wall makes the bounce's colour
  plain to the eye. The dark floor is kept mid (L 0.55) and not near black: a near-black floor returns almost nothing
  (physically right), which would leave the law too little light to read in the dark scheme. With these tokens the
  dark scheme's bounce is about a tenth of the light scheme's (bounce.on 0.0067 against 0.071).
- `shadow=1` (Task 7 fix round 1): test/pages/rig's card (builder there) raised on the ribs, and the key casting with the
  rig's `soft: 0.8`, so the key's shadow falls on the wall: the page test checks that the shadow leaves the bounce as
  it is (the bounce comes from the floor, not along the key).
- `flat=1`: the brief's "flat page with up at +z": no ribs, no floor strip, the default up. The law reads it partial.
- Detail 0.5 (the default), seeds 1 to 3 (bar.json). The seed moves only the sheet's fibres and warp, so the seeds look
  alike.
