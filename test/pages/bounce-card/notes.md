# bounce-card test page: builder's values

The bounce law's second page: the world's up at +z (the default) and a card whose faces turn from it through the page's
tilt. It tests a law, not a look. Every value below was chosen before any check read this page. None was changed after a
reading. Do not copy them into a bar.

- Ribs, sheet, material, key, bounce and tokens: test/pages/bounce's (its notes.md has each reason), so the two pages
  differ only in up, the tilt and the card's outline.
- `tilt: { max: 60, drive: "none" }` (the brief) and the tilt held at load with the hook's `setTilt([0, tilt])`, from
  `?tilt=` (default 45, clamped to the max). 45 degrees (builder): halfway between flat and edge-on, a card held tipped
  back, top away. Its flat face then has n.up = cos 45 = 0.71 and the ribs' faces run from about 0.23 to 0.98, so x =
  1 - n.up spans from near 0 (faces that look almost along up) to 0.77.
- Card (builder): a rounded rectangle 1.3 x 0.8 short-side units with 0.03 corners, centred, on the bare desk (the
  ground token). Its edge is a step from the ribs to the desk, with no bevel, so it draws a thin dark outline.
- `tilt=0`: the card lies flat, but its ribs' slopes (up to 32 degrees) still turn from up, so the law still reads a
  bounce there. The flat page the law reads partial is test/pages/bounce `?flat=1`.
- Detail 0.5 (the default), seeds 1 to 3 (bar.json).
