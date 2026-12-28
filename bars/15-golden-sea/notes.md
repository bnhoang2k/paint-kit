# Golden sea: notes

Bar 15 (Phase 4 Tasks 41 and 8). An open sea at golden hour, the low sun's path toward the viewer: the blind water test's
brief, built only from kit parts (`kitOnly: true`). No reference image (`shelfKey` "none"). The nearest page was
test/pages/ocean (the FFT ocean page, removed on 2026-12-03), which tested the engine, not a look; no value below is taken from it blind. The blind water test's own page was read as a method reference (what to state), never for its code or
values.

Parts: `fields.ocean` (its 64 analytic waves), `materials.water({ body, glint })`, `lights.sun`, `lights.artistSky`, `air`, a
perspective camera. No `lights.ambient`: the sky's fill is the sea's ambient light, and a second ambient would count it
twice. The page is the owner's accepted look (a candidate page with query switches), ported to kit options
with no switch left. The port has since changed the glint, the sea's filtering and the sky's mirror (Phase 4 Tasks 6b, 6c, 2d), so it is no longer frame-equal to the candidate (Parity record): one `paint` call, no query parameter but `seed`. The headline is
plain HTML over the sky (`fields.text` throws under a perspective camera), in `text.always`.

Every value below was written before any check ran on this page. None was changed after a reading, except `settle`, the one value read from a check (the still check's own reading, 2.000 s). Values that come from the owner's review are labelled by their source.

## Numbers

| Number | Value | Kind | Why |
|---|---|---|---|
| View | 960 x 540 | brief | Driver's ruling 3. A 16:9 frame, the shape of a landscape screen. |
| Vertical field (`fovY`) | 24 degrees | builder | About a 56 mm lens on a full-frame camera (24 mm frame height: 2 atan(12 / 56.5) = 24 degrees), a normal lens: the sun and the waves at the size the eye sees them, no telephoto stretch of the path. |
| Horizon | 40% down the frame (ndc y 0.2) | builder | The top 40% is sky, room for the headline and the sun clear of each other; the lower 60% is the sea, the brief's subject. The view looks down by atan(0.2 tan 12 deg) = 2.434 degrees. |
| Eye height | 4 m (0.04 short sides) | builder | A person standing on a small boat's deck or a low sea wall. The bottom row meets the sea 0.04 / tan(2.434 + 12 deg) = 0.1554 short sides (15.5 m) ahead, so near waves fill the bottom of the frame and their glints are single sparks. |
| Eye, target | eye [0, -0.6554, 0.04], target [0, 0.3446, -0.002511] | derived | The eye sits 0.1554 behind the sheet's near edge (y -0.5), so the bottom row meets that edge; the target is one short side ahead along the 2.434-degree look. Up [0, 0, 1]. |
| `metres` | 100 m per short side | builder | The sheet then spans 100 m deep from 15.5 m out, and the air and the ocean share one scale. |
| Sun | 3 degrees up, 5 degrees right of the view; `dir` [0.08704, 0.99483, 0.05234] | builder | A low golden-hour sun. 5 degrees right keeps the disc out of the headline's column at the left; the path still runs toward the viewer. It lands at about ndc (0.23, 0.45): 61% across, 28% down. |
| Sun `kelvin` | 3000 | builder | The colour of direct sunlight a few degrees above the horizon (long air path, red-shifted), the usual golden-hour figure. |
| Sun `disc` | default 0.27 degrees | kit | The real sun's radius (`SUN_DISC`). |
| Air | `density` 0.0001956 per m, `metres` 100 | cited + builder | Koschmieder: extinction 3.912 / V for a visibility V; V 20 km (builder: clear maritime air at evening). So the far sea melts into the horizon's colour while the near sea keeps its own. |
| Detail | 0.5 | kit default | |
| Wind | 10 m/s, heading -pi/2 + 0.35 rad (waves run toward the eye, 20 degrees off straight on) | builder | Beaufort 5, a fresh breeze; a sea running in toward the viewer as from a shore, 20 degrees off so the crests do not lie parallel to the frame's rows. |
| Waves | `metres` 100 | builder | The field draws 64 analytic waves from the seed, its list for 10 m/s (REFERENCE.md, "The wind"). Until 2026-12-03 the page also passed `waves: "analytic"`, `patch` 300 and `chop` 1.5, which this mode never read; they went with the FFT grid. |
| Sky tokens | `--sky-zenith oklch(0.51 0.02 244)`, `--sky-haze oklch(0.7 0.12 48)`, `--sky-warm oklch(0.75 0.12 53)`, `--sky-sol oklch(0.9 0.11 87)` | builder | Rounded samples of the reference photograph's sky (the experiment's `fit.py`). The same in both schemes: the sky does not change with the headline's scheme. |
| Sun token | `--sun-gold oklch(0.80 0.15 55)` | builder from a measurement | Aims the road at the photograph's hue 79 through the kit's shoulder (the experiment's hue test). It is the candidate's `--sun-gold55`. |
| Sky strengths | zenith 0.11574, haze 0.4256, warm 0.48295, sol 0.8346 | builder | The fit (0.1929, 0.4256, 1.9318, 8.346) times the eye factors zk 0.6, warmk 0.25, solk 0.1 (the owner's eye). |
| Sky shape | `uB` 0.03505, `uW` 0.0782, `q` 143, `gc` 1.204 degrees (passed in radians) | builder | The fit's, `uB` times `ubk` 0.5 (the owner's eye). |
| Sun `level` | 0.25 | owner's eye | The sun's step in the experiment's second round. |
| Sun `glow` | `false` | builder | The artist sky carries its own circumsolar light (`sol`, `gc`), so the kit's 10-degree glow would count the same light twice. The candidate's switch for a power-law glow at a 0.02 share has no kit option. `scripts/parity-bar15.mjs` compares this page's linear frame with the candidate's (see Parity record: the port is not frame-equal to the candidate). |
| `below` | `"bounce"` | builder | The second bounce off the sea; light-conserving by the `conserve` law. |
| Water `body` | the `--sea` stop (0.75 light, 0.25 dark) | builder | The deep water's own colour is the sea token, as before. |
| `glint.scale` | 0.125 | owner's eye | Not physics: the visible disc would give 0.023, because `SUN_DISC_GAIN` is 1024, not about 45 000. |
| `glint.glitter.density` | 0.3 | builder | From the experiment's glitter test. |
| `glint.glitter.rate` | 4 per second | owner, 2026-12-02 | Was 14 per second (builder: capillary-gravity dispersion of the 3 cm ripple gives about 16.6 mirror crossings per second; 14 stayed under 15 Hz). With the textbook glint masks (d9fa67b) the page read 4.5 to 5 flashes per second against the flash limit of 3. The owner compared 7, 4 and a dimmer glint scale of 0.09 by eye in a live browser and kept 7, which leaves the glint scale 0.125 unchanged. A diagnostic flash run before the pick (seed 1): rate 7 read 1.5 per second, glint scale 0.0625 at rate 14 read 2. After the revert of 8c154ce widened the glint lobe again, rate 7 read 3.5 to 4 per second at seeds 1 to 3; rate 5 read 3 (on the limit), rate 4 2.5, glint scale 0.0625 at rate 7 failed at seed 2 (3.5). The owner took rate 4. |
| `glint.glitter.drift` | 0.25 m/s | cited, owner (eye), 2026-12-02 | The phase speed of the shortest drawn ripple (3 cm), capillary-gravity: c = sqrt(g / k + sigma k / rho) with sigma 0.0728 N/m and rho 1025 kg/m^3 gives 0.248 m/s. Without it the glitter's cells sat fixed on the sea plane and blinked while the waves slid under them, which the owner saw as "random shaking in the golden light". With glitter off the road was calm but looked less real, so the glitter stays and drifts. The owner compared drift 0 and 0.25 live and kept 0.25. |
| Seeds | 1 to 3 | brief | Driver's ruling 3. Each seed draws a different sea. |
| `alive` | t0 2, t1 3.6 | builder | t0 the ocean's `settle` (2 s, the field's default), t1 1.6 s later, the bars' usual gap. |
| `settle` | 2 | measured | The still check's own reading of the engine's settle time on this page (2.000 s, the ocean's default). Declared so reduced motion rests on that frame. |
| Light-scheme `--ink` | oklch(0.17 0.03 255) | builder | The page's own darkest token (the dark scheme's `--ground`), chosen by the owner's decision to darken the light ink after the headline read 2.95:1 against a floor of 3. |
| Headline | Georgia serif stack, 700, clamp(28px, 6vw, 56px), the ink token | builder | Bar 05's serif stack. Top-left over the sky, at most 45% of the width, so it stays left of the sun. |

## The palette

| Token | Light | Dark | Role |
|---|---|---|---|
| `--ground` | oklch(0.95 0.025 80) | oklch(0.17 0.03 255) | page ground; the no-WebGL ground |
| `--glow` | oklch(0.8 0.12 65) | oklch(0.56 0.13 45) | an accent in the ramp (the sky no longer reads it) |
| `--dusk` | oklch(0.62 0.09 30) | oklch(0.42 0.08 25) | an accent in the ramp |
| `--sea` | oklch(0.42 0.06 240) | oklch(0.27 0.05 245) | the deep water |
| `--ink` | oklch(0.17 0.03 255) | oklch(0.95 0.025 80) | the headline |
| `--sky-zenith`, `--sky-haze`, `--sky-warm`, `--sky-sol` | as in the table | the same | the artist sky's four tones (named tokens, in `palette.named`) |
| `--sun-gold` | oklch(0.80 0.15 55) | the same | the sun's hue (named token) |

## Laws (bar.json)

`sky`, `haze`, `mirror`, `footprint` (with `sunPath`), `ocean`.
`conserve` (from `lights.artistSky` with `below: "bounce"`), `highlight` (from `materials.water`) and `headroom` and
`relief` (from the sun) come from the parts that declare them. `highlight` is not listed in `bar.json` for the same
reason as before: its own reading maps frame pixels to sheet texels one to one, so under a perspective camera the sky
law's part (c) judges the sun's glint with the same verdict.

## Known gaps (known, not pursued)

- No foam and no folding crests: the analytic waves have none, and the kit has no foam.
- The road's bars are straight where the reference photograph's glints are wavy.
- The horizon is flat: no planet curvature.

## Open question

The glint lobe is narrower than the photograph's at 10 to 50 m: 12 to 25 px against 34 to 56 px. Unverified: it has not
been shown to come from the lobe width and not from the wave slopes there. No value was changed for it.

## Parity record (a record, not a limit)

Decision 8 of the plan turned parity into a record. The sea's glint, filtering and mirror were reworked after the
candidate, so no limit is set and none is judged. Read at seed 1, t 4 s, 960 x 540, text hidden, linear read, against
the candidate's `CMB.linear.npy` (sha256 42ca92a1...5d690d5785d, confirmed with `shasum -a 256`), by
`scripts/parity-bar15.mjs` (removed 2026-12-26, in git before it) on the tip a85265b:

| Region | Mean abs diff R / G / B | Max abs diff R / G / B |
|---|---|---|
| Whole frame | 5.003e-2 / 1.788e-2 / 4.794e-3 | 5.406e+1 / 1.933e+1 / 5.078e+0 |
| Near half (rows 270-539) | 8.166e-2 / 2.918e-2 / 7.830e-3 | 5.406e+1 / 1.933e+1 / 5.078e+0 |
| Far half (rows 0-269) | 1.839e-2 / 6.590e-3 / 1.759e-3 | 2.164e+1 / 7.747e+0 / 2.033e+0 |

Mean value, candidate against page: R 0.661 / 0.695, G 0.288 / 0.300, B 0.151 / 0.155. The script prints
"OUTSIDE limits" against its old 1e-4 / 1e-3; that line is a leftover, not a verdict.

## Gate record (tip a85265b, dist built from it)

Run in parts (AGENTS.md section 4). Every part passed except the lines below.

- render, palette, banding-grain, still, hygiene, parts, text-contrast: pass at seeds 1, 2, 3.
- detail: pass at seeds 1, 2, 3 (each run takes over 150 s and cannot be split: it runs every law at detail 0 itself). Shares at
  detail 0 / 0.5 / 1: 0.0960 / 0.0993 / 0.1038, 0.1189 / 0.1206 / 0.1242, 0.0953 / 0.0972 / 0.0998. It failed while 8c154ce
  (the lost variance scaled by the detail share squared) was in: seed 1 fell from detail 0 to 0.5, and seed 3 broke the
  footprint limit at detail 0 (0.0138 / 0.0150). The owner reverted it (2026-12-02).
- relight, each of sky, haze, mirror, footprint, ocean, relief, headroom, conserve, in light and dark: pass at every
  seed, except footprint (b) at seed 3 at glitter rate 4 (see the footprint line below and Open for the owner). Haze first failed at seed 3, light (part (b), sky at level 0: 0.0364 against 0.033). The final review traced it to the
  law counting pixels under half float's smallest normal value (2^-14); after the law dropped them, the gate reads
  (a) 0.0019 to 0.0023, (b) with the sky at level 0 0.0013 to 0.0015, (c) 0.0010 to 0.0012 at seeds 1 to 3, light and dark
  (`--seeds 1`, `2`, `3` with `--checks relight --laws haze`: pass at each).
- highlight: pass in a full run (`highlight pass (judged by sky (c): ...)`: under a perspective camera the sky law's part (c)
  judges the glint). It reads PARTIAL only when run alone (`--laws highlight`), because then the sky law is not in the run.
- flash: pass at seeds 1, 2, 3 at glitter rate 4 (the owner's pick after the revert, 2026-12-02); seed 1 reads 2.5 general
  flashes per second against 3 (WCAG 2.3.1), largest share over 3 per second 17%. At rate 14 it failed at all three seeds: 4.5, 5 and 5
  per second over 32%, 42% and 37% of the 341 x 256 CSS px window.
- Footprint (b) is read over 16 instants (the ratio of sums of the far-third mean, t + 30 frac(k 0.618) s), limit 0.012. Off by, light / dark, after the revert of 8c154ce (rate 7, drift 0.25): seed 1 0.002752 / 0.001491, seed 2 0.005883 / 0.005284, seed 3 0.007974 / 0.007249; at detail 0 0.003614 / 0.002492, 0.006674 / 0.006159, 0.009275 / 0.008670 (the weakest, 0.009275, is 1.29x under). At glitter rate 4 (the flash fix) seed 3 reads 0.0127 light and 0.0121 dark and FAILS (b); the same seed at rate 14 reads 0.0056 light (a probe of one page copy, 2026-12-02), so the slower glitter causes the miss. A footprint gate part takes about 130 s per seed and scheme (up to about 180 s when two run at once), so run it split by --schemes (and --seeds), one command each.
- Mirror law (c), since owner item 2 (de2cc5e): the reflection, divided by its (a) factor, takes 1.009 to 1.019 of the
  expected reflection's change in linear light under the zenith/haze token swap (seeds 1 to 3, light and dark), against a
  floor of 0.587. The expected change weights each wave facet by its own Schlick share. The swap's expected change clears
  the dither noise by 1705 to 1996 times. The planted near miss test/faults/sea-part-stale reads 0.336 to 0.340 and fails
  (c) alone. Mirror (a) limit 0.038 (re-measured after the revert of 8c154ce); bar 15 reads 0.0070 to 0.0112.
- Sun's second test swing: 25 degrees, with the whole disc in frame (centre plus rim); the disc sits 0.06 px off
  `sunDiscPixel` at worst (limit 8).

## Open for the owner

- Flash: closed. The textbook glint masks (d9fa67b) raised it to 4.5-5 per second at glitter rate 14; the owner picked
  rate 7 by eye, then rate 4 after the revert of 8c154ce brought rate 7 to 3.5-4 per second; it passes at seeds 1 to 3.
- Haze: closed. It read 0.0364 at seed 3, light, because of a read-set defect in the law (see Gate record); it now reads
  at most 0.0023 in every part against 0.033.
- Footprint (b): open, accepted by the owner (2026-12-02). At glitter rate 4, seed 3 reads 0.0127 light and 0.0121 dark against
  0.012; rate 14 reads 0.0056 but fails flash. The untested reading: 16 instants are too few to average a slow glitter. The
  owner judged the page good enough by eye and shipped it with this miss. The likely fix is in the law (average over a longer
  time span, with footprint-dropped still failing), not the page. Earlier history: it read one instant, which scattered by
  0.021-0.032; the owner chose a mean over 16 instants (2c6e6b9).
  gate.test.ts holds the page to this one miss at seed 3 and to no other: 0.0128 light and 0.0123 dark on a cloud machine
  (2026-12-27), and 0.0146 and 0.0142 at detail 0, which the detail check forgives because the page misses at its own detail too.
- Mirror (c): closed. It reads a share of the expected reflection's move in linear light (owner, 2026-12-02), so a pool and
  a sea meet one floor, 0.587; the old absolute limit 0.014 is superseded.
- Look review: done live on 2026-12-02. The owner kept glitter rate 7 (now 4, see Flash) and, after seeing "random shaking in the golden
  light", the glitter drift 0.25 m/s (see Options).
