# rig test page: builder's values

This page tests the fill law (`lights.sky` as a fill under a casting key). It tests a law, not a look, and is not
held to a pass on every check. Every value below was chosen before any check read this page. None was changed after a
reading. Do not copy them into a bar.

- Card (centre `[-0.12, 0.06]`, half size `[0.25, 0.15]`, corner 0.03, lift 0.03, bevel 0.01), desk warp 0.4, key
  direction `[-0.6, 0.55, 0.65]` and shadow `{ soft: 0.8 }`: test/pages/shadow.html's (builder there). Reason: a card
  whose shadow already passed the shadow law, so the fill law has a shadow to read.
- Materials: `materials.paper({ tone: 0 })` on the desk (slot 0) and on the card (slot 1) (builder): "a raised paper
  card on paper", both at the ground token's tone, so the card's shadow falls on paper of one tone.
- Key level 0.8: the deck's key level (spec, "The rig": key (1.0, 0.972, 0.925) x 0.80, `teardown-report.md`, "Paper
  lighting model").
- Key kelvin 4500 (builder): a warm afternoon key, warmer than D65, so the page is the spec's "warm key and cool sky".
- Sky `zenith: 1` (the ink token's stop) and `horizon: 0.5` (the one accent's stop) (builder): the fill law's (c)
  swaps the tokens at the sky's two positions, and the ramp sorts accents by lightness, so swapping two accents would
  leave the ramp as it was. The ink and the one accent are a true swap. The page has no text, so the ink token is free
  to be the sky's.
- Tokens (builder): light `--ground oklch(0.93 0.02 85)` (shadow.html's paper), `--ink oklch(0.48 0.13 250)` (a deep
  zenith blue), `--accent oklch(0.8 0.06 230)` (a pale horizon blue); dark `--ground oklch(0.3 0.02 70)`,
  `--ink oklch(0.62 0.12 250)`, `--accent oklch(0.8 0.05 230)`. A real sky is deeper at the zenith than at the horizon.
- Sky level 0.95: set so the light scheme's fill on a flat sheet over the key's equals the deck's ratio, sky
  (0.90, 0.955, 1.04) x 0.31 over key (1.0, 0.972, 0.925) x 0.80 in Rec. 709 luminance, 0.3775. With these tokens
  and the 4500 K key a face along up gathers luminance 0.2469 from the sky at level 1, and the key gives 0.8 x 0.7798,
  so level = 0.3775 x 0.8 x 0.7798 / 0.2469 = 0.954, written 0.95. The dark scheme's paler sky stops gather 0.3326, so
  its fill is a little stronger (no level is set per scheme).
- Detail 0.5 (the default), seeds 1 to 3 (bar.json).
