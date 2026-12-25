# halo test page: builder's values

This page tests the lamp's halo (Phase 4 Task 27: `LampOptions.scatter`, the halo in the shade pass) and the `halo`
law (src/checks/laws/halo.ts). It tests the engine and a law, not a look. The lamp declares the halo law (its `scatter`
is set), with falloff; the matte declares relief. Every value below was chosen before any check read this page. None
was changed after a reading. Do not copy them into a bar.

- The paint call (cited): test/pages/camera-lamp's under `?camera=ortho`, verbatim, which is test/pages/lights.html's
  with its glow taken out: the sheet (warp 0.5), matte, the lamp `at [0.4, 0.1, 0.9]`, `aim [0.42, 0.45, 0]`, cone 20,
  soft 6, level 1.1, kelvin 3000, ambient 0.12, its tokens, detail 0.5 and seeds 1 to 3. Its reasons are in
  test/pages/camera-lamp/notes.md. The camera is the ortho camera, named in the call: the halo law's profile is fitted
  to the ortho ray's closed form (src/engine/lights/lamp.ts, "The halo").
- Added, the strip of bare ground (builder): a field that writes coverage alone, 0 for page x from 0.85 to 0.95, the
  full height of the page (coverage multiplies into the sheet's, src/engine/sheet.ts). Why there: clear of the lamp's
  pool (its aim is at x 0.42 and its 20-degree cone's full-light part reaches about 0.15 of the page either side), and
  full height so it crosses the row through the bulb's foot (page y 0.1), so the halo law's profile row runs over the
  paper and the bare ground alike. 0.1 of the page wide: 96 px at 960, wide enough to read inside its edges.
- Added, the air (builder): `{ density: 0.025, metres: 2 }`.
  - metres 2 is Task 27 part A's GPU probe value (task-27a-report.md), under which the halo was proved against its CPU
    twin. With it the bulb's radius (lamp.ts HALO_BULB, 0.03 m) is 0.015 short sides, 9 px at 600.
  - The density: the criterion (Task 27 part A, open item 6), stated before any reading: the halo alone must not clip,
    so its profile has no run of equal 8-bit values made by the clip. The halo law's (d) reads the halo alone as
    255 x its linear luminance, so the halo alone at the bulb's foot must stay under 1. Target: about half the 8-bit
    range, so the peak keeps 2 x headroom and the profile spans about 128 levels. Computed with the CPU twin
    (lamp.ts `haloLight`, the lamp's colour taken as kelvinToLinear(3000) x 1.1, tint 0, at 960 x 600, the sheet
    flat): density 0.025 gives a halo-alone luminance of 0.517 at the bulb's foot, 0.0744 at 0.1 short sides from it,
    0.0131 at 0.5 and 0.0075 at 0.8. (Part A's probe, density 0.05, read 1.82 in red there: it clips.) The tint 0.15
    the page uses moves the colour a little; the criterion holds with 2 x headroom.
- Added, the lamp's `scatter` (builder): 1, the lamp shows all the air's scatter, the plainest case.
- `?scatter=none` sets the lamp's scatter to null (no halo) and `?air=none` sets the air to null (and the scatter with
  it, since scatter needs air): the no-haze row (the frame with scatter null equals the frame with air null; the haze
  compiles only under a perspective camera) and the control readings below use them.
- The fault pages test/faults/halo-fixed and test/faults/scatter-march-no-jitter are copies with only the fault flag set.

## Falloff reads with the halo off (the driver's ruling)

The lamp declares falloff, which reads the lamp's light as the frame with the lamp on minus the frame with it off. The
halo shines every way round the bulb (the closed form is a point lamp's; the cone does not cut it), so with the halo
in those frames the lamp still adds light outside its cone. The first reading on this page, before any change (seed
1), failed falloff for that reason. The driver ruled (Task 27 part B) that every law but the halo law reads with the
halo off (`scatter: null`, REFERENCE.md "The relight laws read the surface with the halo off"); no page value changed.

| reading (seed 1) | scheme | falloff | outside the cone (limit 0.01) | exponent (2 within 1) |
|---|---|---|---|---|
| before the ruling, scatter 1 | light | FAIL | 0.0156 | 2.10 |
| before the ruling, scatter 1 | dark | FAIL | 0.0699 | 4.97 |
| before the ruling, `?scatter=none` | light | pass | 0.0000 | 1.83 |
| before the ruling, `?scatter=none` | dark | pass | 0.0000 | 1.86 |
| after the ruling, scatter 1 | light | pass | 0.0000 | 1.83 |
| after the ruling, scatter 1 | dark | pass | 0.0000 | 1.86 |
