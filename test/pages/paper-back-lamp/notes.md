# paper-back-lamp test page: builder's values

The second page of the paper branch of the `transmit` law: a lamp behind a printed sheet
(`lights.lamp({ behind: true })`) and paper that passes it (`materials.paper({ transmit })`). Where test/pages/paper-back
lights the whole card from behind with a key, this page's light behind has a place, a cone and an inverse-square
falloff, so the paper's gain is a pool, not an even glow. It tests a law, not a look, and is not held to a pass on
every check. Every value below was chosen before any check read this page (Task 9 part B), and none was changed after a
reading. Do not copy them into a bar.

- The sheet (builder): `fields.sheet({ warp: 0.2 })` (a flatter poster than the card), `fields.text()`, and a
  `fields.shape` portrait rectangle 0.9 x 0.92 short-side units, centred, with an edge 0.004 wide, so a wide band of
  the page's ground (coverage 0) shows left and right for the law's (d).
- `materials.paper({ transmit: 0.8 })` (builder): a thin poster paper that passes most of the light behind it.
- The paper's frost 0.004 short-side units and its thickness share: part A's, as on test/pages/paper-back (see its
  notes.md for both reasons).
- The lamp behind, `at [0.5, 0.55, -0.45]`, `aim [0.5, 0.5, 0]`, cone 34, soft 12, level 1.3, kelvin 2700 (builder):
  a warm bulb 0.45 short-side units behind the sheet's centre, a little low, aimed at the centre; the cone's footprint
  on the back (about 0.3 short-side units in radius) is a pool smaller than the sheet, so its edge and the dark paper
  round it both show through. Its test positions slide `at` and `aim` a quarter view along x (part A).
- The front key, `dir [0.5, 0.5, 0.71]`, level 0.35, kelvin 6500 (builder): a dim neutral light from the upper right,
  so the law's (c) has a front light to move and the paper round the pool still reads.
- `lights.ambient(0.1)` (builder): a little even light.
- Tokens (builder): light `--ground oklch(0.9 0.03 95)` (a pale yellow poster stock), `--ink oklch(0.3 0.08 25)` (a
  dark red print), `--accent oklch(0.72 0.1 150)`; dark `--ground oklch(0.36 0.03 95)`, `--ink oklch(0.18 0.05 25)`,
  `--accent oklch(0.7 0.09 150)`. The paper's tone is the ground (tone 0), so the lamp's light comes through yellowed.
  As on test/pages/paper-back, the dark scheme's print is low in contrast under the front light alone; the page reads
  by the light behind.
- Text (builder): an 800-weight 72 px headline in capitals, so the law's (b) has several thousand fully inked pixels
  inside the pool, and two columns of 15 px body.
- Detail 0.5 (the default), seeds 1 to 3 (bar.json).
