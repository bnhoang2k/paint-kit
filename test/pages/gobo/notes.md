# gobo test page: builder's values

This page tests the gobo law (`lights.key`'s `gobo` option, a patterned mask on a plane above the sheet). It tests a
law, not a look, and is not held to a pass on every check. Every value below was chosen before any check read this page
(Task 8 part A set them; part B recorded them here before the gobo law's first reading). None was changed after a
reading. Do not copy them into a bar.

- The desk: test/pages/rig's sheet (`fields.sheet({ warp: 0.4 })`) and paper (`materials.paper({ tone: 0 })`), both
  builder there. Flat paper, so the only shadow on it is the gobo's, and the relief law still has fibres to read.
- Key level 0.8 and kelvin 4500: test/pages/rig's (the deck's key level, and a warm key against the sky's cool fill).
- Key direction `[-0.6, 0.55, 0.65]` (builder): from the upper left, about 39 degrees above the sheet, so the window's
  plane offset (height x l.xy / l.z, about 0.38 short-side units) is large enough to see and the 60-degree swing of the
  second test position slides the pattern about 0.37 short-side units, inside half the frame on each axis (the law's
  search reaches half the frame).
- `lights.sky({ level: 0.95, zenith: 1, horizon: 0.5 })`: test/pages/rig's sky. Its fill is what the pattern's dark
  part keeps, which the law's (b) reads.
- The window gobo `{ pattern: "window", height: 0.3, scale: 0.2, soft: 0.3 }` (builder): a window a third of the short
  side up; panes a fifth of the short side, so the 3 x 3 window (`GOBO_WINDOW.panes`, the default) spans 0.6 of the short side and
  sits inside the frame with wall round it; `soft` 0.3 gives a penumbra of 0.09 short-side units, an edge that softens
  visibly at that height.
- `GOBO_WINDOW` (src/engine/glsl/gobo.ts, builder): 3 panes a side read as a window, not as a grid, and keep the pattern
  finite, so its cross-correlation has one peak; mullions and frame 0.12 of a pane wide; the seed moves the window by
  up to half a pane each way.
- `?pattern=leaves` gives `{ pattern: "leaves", height: 0.3, scale: 0.12, soft: 0.3 }` (builder): the same height and
  softness, leaves a little over a tenth of the short side, so a few dozen breaks show. `GOBO_LEAVES` (builder): 4
  octaves of fbm, lit above a cut of 0.1 (about half the sheet lit, by eye on the sheet), a noise slope of 1.5 for the
  edge's width, and a drift of a quarter of a leaf at sway 1 on two slow sines (periods about 7.0 s and 10.0 s), which
  reads as a breeze and stays far under the flash check's rate.
- `?sway=<n>` sets `GoboOptions.sway` (default 0, still). The page test's flash row opens `?pattern=leaves&sway=1`.
- `?window=tall` gives the window `panes: [2, 3]`, `aspect: 1.6`, `tilt: 8`, `frame: 0.24` (builder, set before the gobo
  law first read it): a tall two-light window, like a door or a casement, turned a little off square so the tilt shows,
  with a frame twice a mullion's width so the frame option shows (its visible border inside the window is half that,
  0.12 of a pane, against the default's 0.06). It keeps the page's height, scale and softness. It
  stands 0.96 short-side units tall, so it runs off the frame's top edge at some seeds; the law's (a) reads it all the
  same (0.0001 to 0.0008 short-side units, seeds 1 to 3, light and dark, at the commit that added it).
- test/faults/gobo-tilt-slide turns the square window 10 degrees (`tilt: 10`, builder: a turn a page could ask for,
  whose slide error under the fault, 2 x 0.376 x sin 5 degrees, about 0.0655 short-side units, is plain to see).
- `GOBO_MIN_Z` 0.02 (builder, src/engine/glsl/gobo.ts): no key on this page comes near it.
- Tokens (builder, part A): light `--ground oklch(0.93 0.02 85)` (warm pale paper), `--ink oklch(0.48 0.13 250)` (no
  text on the page), `--accent oklch(0.8 0.06 230)`; dark `--ground oklch(0.3 0.02 70)`, `--ink oklch(0.62 0.12 250)`,
  `--accent oklch(0.8 0.05 230)`. The sky's zenith (1) is the ink's ramp stop and its horizon (0.5) mid-ramp, so the fill is
  cool against the warm key and paper.
- `?gobo=none`: the same page with no gobo declared, so the page test reads the relief law on it beside the page with
  the gobo (relief.diff 0.0215 on both at seed 1 light).
- Detail 0.5 (the default), seeds 1 to 3 (bar.json). The seed moves the sheet's fibres and warp and the window's place
  (up to half a pane each way), so the seeds look alike but for where the window falls.
- The law reads the light's two test positions; the relief, highlight and shadow laws read this page with the gobo off
  (`gobo: null`), so the relief law measures the paper's fibres, not the pattern's slide.
