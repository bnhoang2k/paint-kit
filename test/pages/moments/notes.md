# test/pages/moments: where each value comes from

Phase 4 Task 28 part D2: opt-in slope moments (`Material.moments`). Every value below was set before any reading.

- **Ripples** (`fields.shape`, height only): h = A sin(2 pi x / P), x in sheet texels, constant along y.
  - A = 0.001 short-side units: builder, the twill's weave depth (about 0.0011, EXP-001 report section 5), so the
    slopes are cloth-like (amplitude A side sin(2 pi / P) = 0.23 at a 600-texel short side).
  - P = 16 texels: builder, a power of two, so on a sheet 960 texels wide every texel of mip levels 4 to 6 spans whole
    periods, and the recovered variance there is exactly half the slope amplitude's square (moments.test.ts (a)).
- **Material `bump`** (test-only, opts in unless `moments=0`): the ground's colour, spec 0.5, rough 0.1 (specLobe's
  round exponent 116). Builder: a lobe tight enough that a slope variance near 0.026 widens it visibly (exponent 116 to
  about 44.6, glsl/moments.ts's mapping).
- **Camera**: the sky page's low camera (test/pages/sky: eye [0, -0.72596, 0.13211], fovY 40), as test/pages/mips.
  `camera=top`: eye 0.3 short-side units above the centre, fovY 40: a pixel spans 2 x 0.3 x tan 20 / 600 = 3.6e-4
  short-side units, 0.22 texels, and 0.55 texels after the footprint's scale of 2.5, so the read is level 0.
- **Key**: 5 degrees up, ahead of the eye ([0, cos 5, sin 5]), level 0.5, 4500 K (builder: the plane mirrors it about
  1.5 short-side units out, where the low camera's footprint spans several ripples). `camera=top`: [0.2, 0, 0.98],
  so the ripples' slopes catch it. Ambient 0.15.
- **Bounds in moments.test.ts**: half float's unit roundoff U = 2^-11 (IEEE 754 binary16). Level 0's sigma^2 per texel
  is at most 3 U s.s (three rounded values). Levels 4 to 6 within 2% of the analytic variance (builder). Row (c): 1%
  of the highlight's peak (builder, twice the 0.5% the level-0 bound allows).
