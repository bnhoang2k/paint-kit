# Notes: 01 lamp on paper

Each number the page uses, with its source and why. Light profiles are 7 x 7 px mean luma on encoded 0..255 values,
read at 960 x 600, dpr 1, seed 1, t 1, page text hidden, text ink off (the paint alone). The bar profile and the
dark-scheme sweep below were read with the lamp before Phase 4 (bulb z 0.2, head at y 456); the night lamp section
gives the Phase 4 lamp's numbers.
Distances are in short-side units (ss): the bar's short side is 600 px, the reference phone screen's is 300 px.

## Light (`LAMP`, `ROOM`)

| Number | Value | Source | Why |
|---|---|---|---|
| Lamp height `z` | 0.35 ss | the three-way handoff HO-1 (owner-approved, 2026-11-27); EXP-002 and EXP-003 | A bulb this high spreads the pool over the reading column: 89 to 96% of the column lit under the lamp, against 31 to 39% at z 0.2, and the light starts at the lamp, not 15 px above it. No geometry tested gave a bright core as well (core ratio about 1.5 at every cone tried); the handoff accepts broad, even light. Before Phase 4: 0.2, fitted to the reference's falloff profile (1/4 of the peak at 0.31 ss) |
| Lamp source `y` | 0.76 | page layout | The bulb sits on the CSS `.head`, the lit slot in the capsule's top edge, just above the rail (top 80%) |
| Aim `aimY` | 0.3 | page layout | Aims up the page at a grazing angle (23 deg below level), so the pool is a fan that reaches the top of the page, as in the reference |
| Cone, soft | 62 deg, 22 deg | Source: page | The reference's pool starts right at the lamp head (197 at 0.04 ss) and peaks at 0.09 ss. With the aim 23 deg below level, the full-light part reaches 63 deg below level (0.10 ss from the foot) and the soft edge fades to 85 deg (0.02 ss), so the bar's peak sits at 0.08 to 0.1 ss |
| `level` (light paper) | 0.1428 | matched to the old lamp (EXP-004, 2026-11-27) | The EXP-002 method: the light on the column under the lamp (mean, ambient-subtracted, the lamp under the left and the right column) equals the old lamp's at 0.1. Read on this page with the source at the slot (471 px); the handoff's 0.1503 was read with the source at the old head (454 px). Before Phase 4: 0.1, from the reference's peak (208 against 213, under the knee 231) |
| `levelDark` (dark paper) | 0.2861 | matched to the owner's 0.20 call on the old lamp (EXP-004, 2026-11-27) | The same match against the old lamp at 0.20, the owner's look call (Task 14 preview, 2026-11-14; the sweep below). The dark-scheme look target's outside-words reading (target 2) was not re-measured on the new lamp |
| `kelvin` | 5000 | Source: page | The reference's hottest pixel is a little warmer than neutral (blue / red about 0.94 encoded). At 3400 K the bar's hot spot read 137 / 113 / 89 (blue / red 0.65, orange); at 5000 K it reads 168 / 154 / 134 (0.80). The rest of the warmth is the ground token's tint, which paint-kit keeps by design |
| `ROOM.night` (ambient) | 0.06 | Source: page | Unlit paper reads 62 (light scheme) against the reference's 53 to 64 |
| `ROOM.day` | 0 | the Task 14 ruling | Day's light is the window key and the sky (`DAY` below); the sky takes the ambient's job. Until Phase 4 it was 1: the paper at its own colour under full room light, which `DAY`'s target keeps for the window's lit panes |
| `railMin`, `railMax` | the two word columns' centres (0.347 and 0.653 at 960 x 600) | page layout | Read from the columns' boxes on load and resize. Rule: the lamp never travels past the middle of an outer word column, so at either end it stands under that column and its pool lights it (review I3). Measured in the dark scheme at 0.12, seed 1: lit words 5.15:1 with the pointer at the left edge, 5.05:1 at the right edge. The rail itself (CSS 0.08 to 0.92) is drawn wider than the travel. Reference note, not used: in the clip the capsule's left end of travel is about 22% of the width |
| Lamp source `y` (live) | the .head box's centre | page layout | The slot sits 9 px above the capsule's centre, in its top edge, drawn above the capsule. The light's `y` is read from that box on load and resize, so the light and the slot stay together. At 960 x 600 it is 471 px (0.785). Before Phase 4 the head was a T 26 px above the capsule (454 px) |
| Sheet `warp` | 0.4 | builder | Gives a sheet height range of 0.0265, above relight's floor 0.005, so the lamp's relief law reads at detail 0; the shelf gives no relief number for Platen |

Bar profile (light scheme, final values), along the lamp's axis, px above the head: 6: 62, 12: 69, 27: 154,
45: 207, 57: 208, 87: 182, 117: 159, 147: 139, 192: 120, 237: 108, 267: 98, 330: 85, 400: 78. Across at 47 px
above the head: half height (135) at about x -75 and +75 px. Below the rail: 61. Top corners: 70 and 71.
Dark scheme (`levelDark` 0.20, the shipped value): peak 51, unlit 4; with the pointer at either rail end the lit score is 7.07 / 6.90 (sweep row 0.20 below; the gate's resting-lamp lit score is 6.75, range 0.0879).

## Night lamp (Phase 4, three-way handoff HO-1, 2026-11-27)

The night lamp is a reading light built into the capsule: a recessed slot in its top edge faces up the page and is the
light's source. Decided in a three-way session (the owner, ChatGPT, Claude); the owner confirmed the integrated light,
this housing and keeping the day window in the Claude chat. Experiments EXP-001 to EXP-005 ran in scratch copies, never
in this folder.

- Geometry: bulb `z` 0.35, aim 0.3, cone 62, soft 22, kelvin 5000, night ambient 0.06 (HO-1). Levels matched to the old
  lamp (table above).
- Housing (CSS only, no light drawn on the paper): the capsule keeps its 68 x 28 pill and every handler, with a light
  top-to-bottom shade and a light mounting shadow. The slot is 34 x 5 px; by day a dim inset, at night the page's pale
  text token at the lamp's own level (`--glow`, set from `st.lamp` each frame), so the slot and the pool brighten and dim
  together, through interrupted and reversed switches too. At night the housing is the scheme's dark token in both
  schemes. The rail is passive: 4 px, end stops 6 x 10, one tone per scheme mixed toward the paper. The indicator is
  4 px at the capsule's right end, dimmer.
- Light on the column under the lamp, as a share of the old lamp's matched light (EXP-003, light scheme): left end
  1.00, quarter 0.88, mid-travel 0.60, three-quarter 0.88, right end 0.99. No measurable light below the rail.
- Text contrast with the lamp resting at five spots (EXP-005, seed 1), lit words light / dark: left end 5.16 / 6.89,
  quarter 4.75 / 6.31, centre 4.70 / 6.18, three-quarter 4.67 / 6.25, right end 4.93 / 6.59.
- Falloff: at z 0.35 the falloff law's 1.5 x cone ring meets the sheet 40 px under the page. The kit's outside probe now
  steps the ring down to the first that lands (8dc822e); this bar reads at 1.4 x, 0.000 from lamp off.
- Not reached: the pronounced bright core first asked for. ChatGPT and the owner accepted broad, readable light.
- The bulb's height cannot be drawn: the housing sits flat on the rail, and the falloff reads as a taller fixture.

## Night halo (`AIR`, `LAMP.scatter`, Phase 4 Task 29)

At night the lamp shows a halo: its light scattered toward the eye by the air round the bulb (lamp.ts, "The halo").
Both values below were written before the first gate, sheet or screenshot of the halo on this page. The lamp's
`level` and `levelDark` do not change. How strong the glow looks is the owner's call at the wave 3 look review
(Task 30); neither value was chosen for a look or a check.

| Number | Value | Source | Why |
|---|---|---|---|
| `AIR.metres` | 2 | test/pages/halo (Task 27 part A's probe value) | The kit's one air the halo was proved under against its CPU twin. It makes the bulb's height 0.35 ss = 0.7 m, a fixture taller than a desk lamp, which agrees with the note above that the falloff reads as a taller fixture. The bulb's radius (lamp.ts `HALO_BULB`, 0.03 m) is then 0.015 ss, 9 px at 600 tall: the same size as the slot's half-width (17 px), so the glow's core is about the lit slot's size |
| `AIR.density` | 0.025 per metre | test/pages/halo | The halo page set it by one criterion, written before its readings: the halo alone must not clip (its peak keeps 2 x headroom under 1). Checked on this lamp before any reading here, with the CPU twin (lamp.ts `haloLight`, colour `kelvinToLinear(5000)` x the level, tint 0, flat sheet, 960 x 600, bulb at page y 0.785): the halo alone peaks at the bulb's foot at linear luminance 0.061 (light, level 0.1428) and 0.122 (dark, 0.2861), so the criterion holds with 16 x and 8 x headroom. The page lamp's level is 1.1, so this lamp's halo is about 8 x dimmer at its foot. As a scattering coefficient, 0.025 per metre is a light mist (Koschmieder: visibility 3.912 / 0.025 = 156 m) |
| `LAMP.scatter` | 1 | test/pages/halo | The lamp shows all the air's scatter: the physical case, with no share taken off. A share under 1 would be a look knob, and the look is judged at Task 30 |

The twin's halo alone along the row through the bulb's foot, ss from the foot (light / dark): 0: 0.0610 / 0.1223,
0.05: 0.0169 / 0.0339, 0.1: 0.0084 / 0.0167, 0.2: 0.0039 / 0.0077, 0.5: 0.0013 / 0.0026. At the typed block's
bottom edge (page y 0.72, 0.065 ss above the foot): 0.0131 / 0.0262. The glow lies behind the lowest typed lines, so
text contrast at night is the check this halo can move most (dark scheme: the pale words on dark paper).

- Under the ortho camera `air` compiles no haze; it feeds the halo alone (Task 27).
- The halo's colour is the lamp's colour uniform (the kelvin tinted toward the palette, times the level), so it
  follows `st.lamp`: it fades with the cone in the day / night tweens and is exactly 0 in day, where the lamp's level
  is 0.
- The halo law (declared by the lamp's `scatter`) reads in the default view. Its (c) has no bare ground to read here
  (the paper covers every sheet texel), so that half is skipped and named, "bare ground: none on this page; shown on
  test/pages/halo" (the owner's ruling, Task 29); the lamp-off half still judges. Gate at seeds 1 to 3, light and dark:
  (a) 0.00 px from the bulb's foot at both test positions, (b) misfit 0.0005 to 0.0018 (limit 0.021 since Task 43 step 3,
  was 0.014), (d) ratio 1.34 to 1.47 (limit 2.407 since Task 43 step 3, was 3.499).
- Relief and falloff read with the halo off (the relight laws' rule), so they read as before: falloff 1.4 x cone
  0.0000 from lamp off.
- **Day is unchanged.** The day view's frames (light and dark, seeds 1 to 3, t 1 and 3, 960 x 600, dpr 1) were saved
  before the edit and compared after it: 0 channel values differ in all 12. Night changed by design: up to 16 levels
  in light, 75 in dark.
- No recompile while the lamp moves: gate.test.ts's slide row (31 frames, 13 lamp places, shade compiles 1 -> 1).
  With the bulb's place baked into the halo's GLSL text it read 5 -> 33 (red).

**Open item for the owner's look review (Task 30): text contrast at night, light scheme.** The glow lies behind the
lowest typed lines. The worst tenth of lit glyphs reads 4.56, 4.56 and 4.53 at seeds 1, 2, 3 with the halo, against
4.70 at seed 1 without it; the limit is 4.5, so the margin is 0.03. The dark scheme rises (6.18 without, 6.49 to 6.64
with). If the owner wants a stronger glow, this check is the one it would cross first.

## Day (`DAY`, Phase 4 Task 14)

Day is sun through a window: a key with a `window` gobo, and the sky's fill in the gobo's shade. The light list is one
fixed list in both modes, `[lamp, key, sky, ambient]`, and a mode sets levels only. Day: the key and the sky at their
`DAY` levels, the lamp and the ambient at 0. Night: the key and the sky at 0, and every night level as before (lamp
`level` / `levelDark`, ambient 0.06). A light at level exactly 0 declares no law, so night still reads the lamp's
relief and falloff, and day reads the key's relief and gobo (bar.json's day view). `?mode=day` opens the
page in day with no tween. Every value in the tables below was written before the first gate or sheet run of the day view.

**Level target (stated first).** On a flat sheet of the paper, the window's lit panes (key plus sky) get the light
the old day gave, the ambient at 1 (luminance 0.9997 in both schemes, `paletteLight(6504, 0.3)` on the bar's ramp).
The shade (the sky alone, the mullions' and frame's shadow) gets a third of that: a 3 : 1 lighting ratio, the
standard portrait key-to-fill ratio, which keeps a visible window and shade where text still reads. Before any run I
checked the readability this gives the always-read screen text in the light scheme by hand: the ink (luminance
0.0122) on the paper in shade (0.8044 x 0.333 = 0.268) is (0.268 + 0.05) / (0.0122 + 0.05) = 5.1 : 1, over 4.5. In
the dark scheme the text is the pale ink on dark paper, so shade only raises its contrast. So:

- sky gather on a flat face = 0.9997 / 3 = 0.3332;
- key on a flat sheet = 2 x 0.9997 / 3 = 0.6665.

The numbers come from the engine's own closed form (`skyGather` at c = 1, `skyColours`, `paletteLight`, from
`dist/src/engine`; script `day.mjs`, kept in a scratch folder), on the bar's tokens:

| Quantity | Light scheme | Dark scheme |
|---|---|---|
| Sky gather luminance per unit level (zenith ink, horizon ground) | 0.2762 | 0.5089 |
| Sky gather a/L, b/L | 0.0009, 0.0096 | 0.0018, 0.0210 |
| Key colour luminance per unit level (4500 K, tint 0.15) | 0.7798 | 0.7799 |
| Key colour a/L, b/L | 0.0175, 0.0544 | 0.0170, 0.0505 |
| Sky level for 0.3332 | 1.2067, so **1.21** | 0.6550, so **0.65** |
| Key level for 0.6665 | 0.8549, so **0.85** | 0.8548, so **0.85** |

The sky's level differs by scheme because its colours are the tokens, and the light scheme's ink is dark (the gather
is mostly the zenith). The key's colour is the kelvin's, so one level serves both. The sky's b/L (0.0096, 0.021) is
under the key's (0.054, 0.051) in both schemes, so the shade reads cooler than the lit panes: the spec's warm key
and cool sky.

| Number | Value | Source | Why |
|---|---|---|---|
| Sky `zenith`, `horizon` | 1 (the ink), 0 (the ground) | the Task 14a ruling | The two tokens of low chroma, so the sky is near neutral under the warm key. Zenith on the ink: in the light scheme (the bar's first scheme) a clear sky is deeper overhead than at its pale horizon, and the ink is the bar's deep, cool token there |
| Sky `level` | 1.21 light, 0.65 dark | closed form, the target above | The sky alone gives a flat face a third of the old day's light |
| Key `level` | 0.85 | closed form, the target above | The key gives a flat sheet two thirds of the old day's light, so lit panes (key plus sky) match the old day |
| Key `kelvin` | 4500 | builder | An afternoon sun: photography tables put morning and late-afternoon sun at about 3500 to 4500 K and midday sun at 5000 to 5500 K. The warm end of the day keeps the key warmer than the near-neutral sky, so the shade reads cooler; it is also a little warmer than the lamp's 5000 K, so day and night do not share one light colour |
| Key direction | 40 degrees up, from the upper left (azimuth 135 degrees): `dir` = (-0.5417, 0.5417, 0.6428) | builder | Upper left is the usual light for lit surfaces, so the warp's relief reads as raised. 40 degrees is a mid-afternoon sun, low enough that the key rakes the warp (relief) and high enough that the gobo's slide stays in the frame (below) |
| Gobo `pattern` | `"window"` | the spec | Sun through a window |
| Gobo `scale` (pane width) | 0.4 ss | owner, look review (was 0.3, builder) | The window patch is 3.48 x `scale` across (three panes, two mullions and the frame at 0.12 x `scale` each): 1.39 ss, a third taller than the page, so it runs off the page's top and sides and does not read as a centred grid. At 0.3 (1.04 ss) it sat whole on the page and read as a printed grid (the owner, Task 15). Kept with the 2 x 3 tall panes below: the window is then 0.8 ss wide and 1.92 ss tall, so it runs off the top and bottom |
| Gobo `height` | 0.3 ss | builder | The engine's slide for the key's two test positions (`goboShift(0.3, dir, dir swung 60 degrees)`) is (0.093, 0.345) ss, under half the frame on each axis (0.8, 0.5), so the window stays on the page at both. A taller mask would throw it off the short axis (0.4 gives 0.46) |
| Gobo `soft` | 0.065 | builder, from the sun's size (was 0.048 at scale 0.3) | A real window 1 m wide, 1.5 m from the desk, throws an edge blur of 1.5 x tan(0.53 degrees) = 0.0139 m under the sun (0.53 degrees across), 1.4% of the window's width. Kept at that share of this window (1.39 ss): 0.0195 ss of penumbra, so `soft` = 0.0195 / 0.3 (the height) = 0.065. The 1.5 m is a real room's, not `height`'s 0.3 ss: `soft` keeps the penumbra's share of the window, not the room's geometry. The mullions (0.048 ss) keep a dark core |
| Gobo `panes` | 2 x 3 (cols, rows) | builder, from the owner's look review list | The owner's list (Task 15) asked for fewer, taller panes, 2 x 2 or 2 x 3. Three rows of two is a tall sash window, and with the tall panes it is far taller than wide, so it reads as a window and not as a grid |
| Gobo `aspect` | 1.6 | builder, from the owner's look review list | The owner asked for panes about 1 : 1.6, a common sash pane shape. At `scale` 0.4 the window is 0.8 ss wide and 1.92 ss tall, so it runs off the page's top and bottom (the kept "runs off the page") |
| Gobo `tilt` | 8 degrees | builder, from the owner's look review list | The owner asked for 5 to 12 degrees, so the window does not sit on the page's axes. 8 is the middle of that range |
| Gobo `frame` | 0.24 (of `scale`) | builder | Twice the mullion's 0.12: a window's outer frame is usually about twice as wide as its glazing bars. The frame is centred on the window's outer edge, so only half of it (0.048 ss) falls inside; the rest joins the wall's shade |
| Gobo `sway` | unset | builder | A window does not sway |

The day key has no cast `shadow` (the ruling): the gobo is its shadow on the flat sheet.

**The day view does not list `fill`** (owner, 2026-11-27): near-neutral tokens give fill (c) nothing to read; fill is
proven on the rig and gobo pages. Measured at seed 1 before the decision: swapping the ink and the ground moves the
sky's own colour only about 0.0024 (light) and 0.0027 (dark) in OKLab a, b over L, and the shade follows it (0.0021
and 0.0025), so no shade can clear `relight.fillMove` (0.020). The gobo law's (b) still reads the sky in the shade.

## Dark-scheme night: look target (written before the sweep, fix round 1)

The dark scheme's night is the same light on dark paper. Its look target, stated before any value was measured:

1. Lit words read as body text. The words in the pool core reach at least 4.5:1 (the WCAG body-text level) at the
   worst tenth of their glyph cores. "Pool core" is the pixels text-contrast scores as lit: ink-off luminance at
   least half the frame's 99th percentile.
2. Words outside the cone sink. The glyph cores of #typed outside the pool core have a median contrast under 3:1
   (the WCAG large-text level), so they do not read as text at a glance.
3. The pool does not clip. Its peak (7 x 7 px mean luma, encoded) stays under the shoulder's knee (231), the rule
   `level` already follows in the light scheme.

Among values that meet all three, the dimmest lamp wins: the night stays dark and the outside words sink most. If
the value the target picks fails a gate check, that is reported, and the target does not move.

### Sweep (fix round 1, 2026-11-14)

Dark scheme, 960 x 600, dpr 1, t 1, page text hidden, lamp at rest unless named. Grid: `levelDark` 0.1, 0.15,
0.2, 0.3 with the night ambient 0.06; the night ambient (dark scheme only) 0.1 and 0.15 with `levelDark` 0.1, and
0.1 with 0.15. The lit score crossed 4.5 between 0.1 and 0.15, so 0.11, 0.12 and 0.13 were added to find the
dimmest. "Lit" is the worst tenth of lit glyph cores (scored as text-contrast scores them); "outside" is the median
contrast of the other glyph cores; "range" is the paint's luma p95 - p5 (text-contrast's floor is 0.07); "peak" is
the pool's 7 x 7 mean luma. Seed 1 unless named; "ends" is the lit score with the pointer at the left / right edge.

| levelDark | ambient | Lit (target >= 4.5) | Outside (target < 3) | Range | Peak | Ends | What the frame shows |
|---|---|---|---|---|---|---|---|
| 0.10 | 0.06 | 4.23 (fails 1) | 2.19 | 0.0560 | 36 | 4.64 / 4.56 | Near-black page; only the gutter words ("warm", "rail", "line.", "Slide it", "the rest.") turn cream; no pool visible on the paper |
| 0.11 | 0.06 | 4.49 (fails 1) | 2.24 | 0.0599 | 38 | 4.78 / 4.64 | As 0.10 |
| **0.12** | 0.06 | **4.72; seed 2: 4.83; seed 3: 4.79** | 2.28 | **0.0639** | 39 | 5.15 / 5.05 | As 0.10, the gutter words a little brighter; the pool is a faint smudge under the last lines |
| 0.13 | 0.06 | 5.13; seeds 2, 3: 5.07, 5.04 | 2.39 | 0.0675 (seed 3: 0.0706) | 41 | 5.41 / 5.29 | As 0.12 |
| 0.15 | 0.06 | 5.45 | 2.41 | 0.0753 | 44 | 5.92 / 5.79 | The fan starts to show as light on the paper above the gutter |
| 0.20 | 0.06 | 6.75 | 2.71 | 0.0902 | 51 | 7.07 / 6.90 | A clear grey fan rising from the gutter; outer words still dim grey |
| 0.30 | 0.06 | 8.76 | 3.17 (fails 2) | 0.1146 | 63 | 9.03 / 8.94 | A bright fan; the outer words lift and read too |
| 0.10 | 0.10 | 4.51 | 2.65 | 0.0557 | 37 | 4.87 / 4.68 | Whole page charcoal; pool not visible; outer words greyer |
| 0.10 | 0.15 | 4.71 | 3.19 (fails 2) | 0.0546 | 38 | 5.27 / 5.01 | Whole page lighter charcoal; every word reads, the pool does not show |
| 0.15 | 0.10 | 5.88 | 2.94 | 0.0714 | 45 | 6.18 / 6.03 | As 0.15 / 0.06 on a greyer page |

Result: every row meets target 3 (peaks 36 to 63, far under 231). The dimmest lamp that meets targets 1 and 2 at
seeds 1 to 3 is `levelDark` 0.12 with the night ambient 0.06 (0.11 misses target 1 at seed 1). The ambient lever is
worse on its own terms: raising the room light lifts the outside words (2.65 and 3.19) and shrinks the range
(0.0557, 0.0546), so the night ambient stays 0.06 in both schemes. **At 0.12 the range is 0.0639, under
text-contrast's floor 0.07: the target's pick fails the gate (reported, not tuned).** The first grid value that
meets both the target and the floor at seed 1 is 0.15. The dark cells go to the owner in the Task 14 look review.

Look call (the owner, 2026-11-14): after seeing night frames at 0.12, 0.15 and 0.20 side by side, they chose 0.20, the dimmest level where the cone is visible.

## Beats (`BEAT`)

| Number | Value | Source | Why |
|---|---|---|---|
| `dimS` | 0.4 s | Source: frames, 0.1 to 0.5 s | Day to night: the room light goes down |
| `growS` | 0.5 s | Source: frames, 0.5 to 1.0 s | Then the cone grows, after the dim |
| `outS` | 0.4 s | Source: frames, 7.0 to 7.4 s | Night to day: cone out and room up together |
| `holdS` | 0.45 s | builder (not in the clip) | The clip shows no finger. Long enough that a tap does not switch |
| `slopPx` | 8 px | Android's default touch slop (8 dp) | A press that moves further than this from where it went down is a drag: it cancels the hold and slides the lamp. A still finger jitters a few px, so a smaller slop would cancel real holds |
| `followTau` | 0.1 s | builder (not in the clip) | The clip shows no finger, so it has no pointer lag. An exponential follow keeps the lamp's travel smooth |
| `keyStep` | 0.04 | builder | Arrow keys move the lamp about 1/19 of the rail per press |

Reduced motion: the lamp jumps to the pointer and the day / night switch is immediate.

## Live checks (2026-11-14, headless Chromium, software WebGL)

- Pointer moved to x 250: the lamp eased there; the pool lit the left half of the typed words, and the right half
  sank toward the grey paper.
- A 0.7 s hold on the capsule switched to day ("Day mode"): the lamp went out and the paper showed at its own colour.
  A 0.2 s press did not switch. No page errors.
- Fix round 1 (gate.test.ts, second test): a 1 s drag on the capsule (10 moves of 20 px, 100 ms apart) keeps
  night, and a still 1 s hold switches to day. Before the slop fix the drag switched to day (red); after it, green.
- Fix round 1, short viewports: at 400 x 250 and 640 x 300 the head (172 to 176 px at 250 tall) clears the
  capsule's top (186) and reads as a T on a post above it; the sheet's 400 x 250 cells now show the head.

## Page-capture readout (bar-study-capture.md step 4)

Not run as a comparison. The reference has no WebGL trace (`gl summary`: 0 draw calls per frame), so `gl compare`
has no channels to compare, and its frames show the 60fps.design gallery page around a phone-sized video, so
`compare --blur 4` would score the gallery's chrome against the bar. The profile numbers above stand in for it.

## Frame time

Not measured. It is read by eye on real hardware in the Task 14 look review.

## Look review (Task 14, 2026-11-14)

Verdict: **keep**. The owner: "Keep". Open points kept as notes, not fixes: the bar opens at night (the reference clip opens in day); in day mode every word reads wherever the lamp is. Frame time: not measured (the session window was not on screen during the review).

## Look review (Phase 2 Task 5, 2026-11-16)

Read live in the browser pane, dark then light, at a build of 1b7db11. The only change since the last review: the paper's dial-driven fibre variation is zero-mean (Phase 2 Task 2c), so the fibres no longer shift the page's tone as the detail dial rises.

- Dark: **keep**. The owner: "Keep (Recommended)".
- Light: **keep**. The owner: "Keep (Recommended)".

## Look review (Phase 4 Task 15, 2026-11-27)

Read live in the browser pane, light scheme, day then night, at a build of 0be90ef. The owner also asked ChatGPT for an
opinion on two screenshots (day and night) and agreed with it.

- Day: it reads as window light, but too simple: a square, centred, screen-aligned grid with even blur reads as a
  printed grid. Fix round 1: the window grew from `scale` 0.3 to 0.4 so it runs off the page (table above). **Kept.**
  The owner: "Keep it". Gate day view at seeds 1 to 3 passed after the change.
- Day, left for a kit change (follow-up): the window gobo is always 3 x 3 square panes on the page's axes. Tall panes
  (about 1 : 1.6), a small tilt, a thicker frame than the mullions, and a softer edge where the frame sits farther from
  the paper need new gobo options. A cooler shade needs a sky on a cooler token. (Since then: the kit's window gobo
  takes `panes`, `aspect`, `tilt` and `frame`, and the day window uses them; see the Day table. Still open: the softer
  edge where the frame sits farther from the paper, and the cooler shade.)
- Night: "kinda awkward". ChatGPT's reading, which the owner agreed with: the warm glow does not tie to the lamp, which
  reads as a slider knob, not a light source; the pool reads as a soft wedge more than a lit patch with a core. Left
  for a follow-up: the lamp's look (a lit opening, a housing, a contact shadow, light on the rail) and the cone's
  profile. Night was not changed in this review. (Since then: the night lamp section above.)

## Look review (Phase 4, night lamp, 2026-11-27)

Read live in the browser pane, light scheme, night, seed 1, with the five changed parts ringed (slot, housing, rail,
indicator, pool). Verdict: **keep**. The owner: "Lgtm".
