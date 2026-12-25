# paper-back test page: builder's values

This page tests the paper branch of the `transmit` law: a key behind the sheet (`lights.key({ behind: true })`) and
paper that passes it (`materials.paper({ transmit })`). It tests a law, not a look, and is not held to a pass on every
check. Every value below was chosen before any check read this page (Task 9 part B), and none was changed after a
reading. Do not copy them into a bar.

- The sheet: test/pages/paper.html's `fields.sheet({ warp: 0.35 })` and `fields.text()`, both builder there. The
  warp gives the paper some height, so the thickness share (below) is read on a sheet that is not flat everywhere.
- The card (builder): a `fields.shape` rectangle 1.24 x 0.8 short-side units, centred, with an edge 0.004 wide. It
  leaves a band of the page's ground (coverage 0, no surface) on every side, so the law's (d) has bare ground to read.
- `materials.paper({ transmit: 0.6 })` (builder): a little over half of the light reaching the back passes, so the
  light behind shows clearly through the paper without the front light vanishing beside it.
- The paper's frost, 0.004 short-side units (`PAPER_FROST`, builder, part A): paper is a thin diffuser (about 0.1 mm),
  and light from its back spreads over about its own thickness, far under a pixel at page scale. 0.004 (about 2.4 px
  on a 600 px sheet) is about the smallest spread the 9 frost taps show, so a sharp edge behind reads softened
  through the fibres, never with glass's wide frost.
- The thickness share `exp(-3 x max(h, 0) / 0.0625)` (part A): 0.0625 is cited (the tallest height the 8-bit sheet
  stores); the 3 is the builder's (that height passes about 5%, a lift of about 0.01 about 60%).
- The key behind, `dir [0.3, 0.25, -0.92]`, level 1.1, kelvin 2900 (builder): a warm light a little to the upper
  right behind the card, about 67 degrees off the sheet's back, so its back lambert is high and the swing of its test
  positions (60 degrees about z) keeps it behind.
- The front key, `dir [-0.45, 0.4, 0.8]`, level 0.45, kelvin 5600 (builder): a dim cool light from the upper left, so
  the paper's front still reads (the relief law reads it) and the law's (c) has a front light to move. Dim, so the
  light from behind is the larger share of the paper's light.
- `lights.ambient(0.15)` (builder): a little even light, so the ink reads where neither key reaches it.
- Tokens (builder): light `--ground oklch(0.93 0.02 85)` (a warm pale paper), `--ink oklch(0.26 0.03 260)`,
  `--accent oklch(0.7 0.12 60)`; dark `--ground oklch(0.32 0.02 70)`, `--ink oklch(0.16 0.02 260)` (printed ink is
  dark on either paper: the light behind shows it as a dark print), `--accent oklch(0.74 0.11 60)`. The paper's tone is
  the ground (tone 0, the default), so the light through it is warm. The dark scheme's ink on its dark paper is low in
  contrast under the front light alone: the page reads by the light behind, as a backlit print does. It is a law page,
  not a reading page.
- Text (builder): a Georgia heading at 700 64 px, so the law's (b) has several thousand fully inked pixels, and two
  lines of 20 px body. Placed inside the card.
- Detail 0.5 (the default), seeds 1 to 3 (bar.json). The seed moves the sheet's fibres and warp, so the seeds look
  alike.
- The law reads the printed pixels as those whose sheet ink is at least 0.5 (`PAPER_INK`, builder in
  src/checks/laws/transmit-paper.ts): a pixel more ink than paper.
