# pool-step test page: builder's values

The absorb law's second test page: one tone at two depths. It copies test/pages/pool-depth (its pool, metres, tone,
tokens, pull and light; see that page's notes.md for each value's reason) and changes only the floor: flat, with a
lifted layer. It tests a law, not a look, and is not held to a pass on every check. Every value below was chosen
before any check read this page, and none was changed after a reading. Do not copy them into a bar.

- No rise map: the floor is flat, 1.0 short sides deep (3 m).
- The slab: the field's lifted layer, `layer: { picture, rise: 0.6 }`. Rise 0.6 is bar 05's card rise
  (bars/05-pool-light/notes.md, RISE) and the rise part A's probe read, so the slab sits 0.4 deep (1.2 m). Its picture
  holds the floor's own tone in red (code 128, ramp position 0.5) and its coverage in green.
- The slab covers the middle 0.7 of the page each way (builder), about half the floor, so each depth holds about half
  the law's grid points. Its edge is hard (coverage 0 or 1 per pixel, no anti-alias): the material blends the layer by
  coverage, and `__paint.fields()` reports one depth per point, so a soft edge would mix two depths into one reading.
