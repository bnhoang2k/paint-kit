# sky-all-water

The sky and mirror laws on an all-water perspective page (Phase 4 Task 2b). It is bar 15's build with no headline, and a
sky from `lights.artistSky`. Nothing here is a look value: the page tests the laws.

## Values

- Camera, sea, sun, air: copied from `bars/15-golden-sea/index.html` (camera eye 4 m up, fovY 24; Beaufort 5 wind,
  100 m per short side, the analytic sea (the FFT grid it first ran, patch 300 and chop 1.5, was removed on 2026-12-03); sun dir `[0.08704, 0.99483, 0.05234]`, level 1, 3000 K; air density 0.0001956 per 100 m).
- Sky: `lights.artistSky` with the tokens, strengths and shape of `test/pages/artist-sky.html` (bar 15's), `below: "none"`.
- Water: `materials.water({ body })`, `body` the `--sea` ramp stop (light 0.75, dark 0.25), as bar 15.
- No ambient, key or lamp, no field but `fields.ocean`, one slot (the water).
- `?stripe=1` (builder): a matte in slot 1 on the box x -0.03 to 0.03, y 0.1 to 0.13 (short-side units). Fixed from the
  brief's condition "one matte stripe under MIN_SET_PX (400 px)", so it must hold some but under 400 pixels. The first
  box tried, 0.02 x 0.002, held 0 px (under one texel); the second reads 194 px. The law's limits were not touched.
- `?fault=<name>` plants an engine test fault (faults.ts `TEST_FAULTS`).

## Why the page reads as it does

- The matte patch has no slot: every slot is water, so the sky law calls it not applicable.
- No light but the sky and the sun is on, so (b) is not applicable.
- (c) reads the sun's disc at the declared direction and at the swung one (60 degrees about the view axis). Under bar 15's
  24 degree lens the swung disc lies at x = -1343 px of a 960 px frame, so (c) reads partial. See task-2b-report.md.
