# sun-glint test page: builder's values

This page gives row (e) of test/pages/sun/sun.test.ts an ortho page of its own (Task 25 part B round 2, option A): the
highlight law reads `lights.sun` on a page with no key. The highlight law's camera rule reads partial under any
perspective camera (Task 23, the owner's decision), and test/pages/sun through the ortho camera shows no glint (a
straight-down view of a sun 10 degrees up on a 0.45 warp; Task 25 part B report, concern 1). It tests the engine and
its laws, not a look. Every value was chosen before any check read this page; none was changed after a reading.

- The source (picked before any reading): test/pages/islands.html, a test page that passes the highlight law today
  (test/pages/relight.test.ts, "glossy islands on a brighter bare ground pass highlight: the ground is not read").
- Copied verbatim from it: the tokens (light and dark), the disc field (5 x 3 grid, pitch 0.2, radius 0.07, dome 0.03),
  `materials.sheen({ roughness: 0.15 })`, `detail: 0.6`, seed 1, and `lights.ambient(0.3)`.
  Both pages wrote the roughness 0.3 until sheen took one width scale at every anisotropy (ANISO_ROUND,
  shade.ts): the number changed so that the highlight's width did not (sigma 0.104 before, 0.106 now).
- The light: islands' `lights.key({ dir: [-0.45, 0.55, 0.7], level: 0.6 })` replaced by `lights.sun` with the same
  props. Its kelvin is the default (D65) in both, as islands declares none. `disc` is the default, 0.27 degrees, and
  draws nothing here: under the ortho camera no ray misses the plane, so the disc and glow do not compile.
- The camera: `{ kind: "ortho" }`, written out (islands leaves it unset, which is the same camera).
- Left out: islands' `?screen=1` switch (a halftone screen for the linear read's alpha row), which row (e) does not use.
- Added: `?seed=` read into `seed` (default 1), as test/pages/sun does, so a gate run at another seed draws that seed.

## Relief fails here by design

`lights.sun` declares the key's laws, relief among them, so the gate runs relief on this page. It fails: moving
the sun changes the frame by 0.0045 at seed 1 (light scheme), at or under relight.reliefDiff 0.013 (gate, `--checks
relight`, Task 25 closing round). The page copies islands.html, whose discs dome only 0.03 on a flat page, so
there is almost no height for relief to read. Its highlight, headroom and row (e) pass.

The owner decided (2026-11-28) to record this, not to change the page: it tests the highlight law on a sun alone,
and no value is changed after a reading. The decision is scoped to this page, as the sky page's is.
