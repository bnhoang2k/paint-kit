# conserve test page: builder's values

This page tests the conserve law (`lights.artistSky` with `below: "bounce"`, src/checks/laws/conserve.ts). It tests a
law, not a look. Every value below was chosen before any check read this page.

- The sky: bar 15's, as test/pages/artist-sky.html carries it. Tokens `--sky-zenith`, `--sky-haze`, `--sky-warm`,
  `--sky-sol`; strengths 0.11574, 0.4256, 0.48295, 0.8346; shape uB 0.03505, uW 0.0782, q 143, gc 1.204 degrees; the
  sun's direction (0.08704, 0.99483, 0.05234). The sky has no scheme values, so the law reads alike in light and dark.
- `below: "bounce"`: the sky declares `conserve` only then (lights/artist-sky.ts). The page lists the law in bar.json too.
- One matte card on a sheet, seen by test/pages/artist-sky.html's low perspective camera (builder): the law reads no frame,
  so the card and the camera are only what the page draws; the horizon in frame gives the render check a picture.
  No sun light and no pool (builder): the sun light declares `headroom`, and the pool the sky and mirror laws; this page
  tests conserve alone.
- The planted faults (test/faults/conserve-clamp, conserve-zero, conserve-mirror-one) are copies of this page with the
  engine fault flag set and nothing else changed.
- Seeds 1 to 3 (bar.json): nothing on the page takes a seed.
