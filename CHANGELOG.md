# Changelog

Each version starts with a short list in plain words, then the details. At release, rename
"Unreleased" to the new version number.

## 0.2.1

### In plain words

- The open sea no longer shows small black dots on a Mac's graphics chip.
- A new one-minute check for people who work on the kit draws its pages on a Mac's graphics chip and finds dots like those.

### Details

- `fields.ocean`: the wave sum asked for `pow(0, 0)` in a trough, which GLSL leaves undefined and a Mac's GPU answers with NaN. A new page test, defined-pow.test.ts, finds such a power on SwiftShader.
- `pnpm test:chip`: a short run on the GPU (ANGLE Metal). It never counts as a pass: it exits 1 on a fault and 2 on none. No limit, page test or SwiftShader run changed. The 26 page tests that must stay on SwiftShader are named in `test/chip/list.ts`.
- Known limit: on a Mac's GPU the ocean law fails on a sound sea. The GPU's rounding draws a few of the 64 waves with another length and heading than the law's own list, so the law reads the wrong waves. Read with the GPU's own list, every wave travels along its heading at the right speed (REFERENCE.md, the ocean law's named limits).

## 0.2.0

### In plain words

- A library of real material swatches now ships with the kit: wood, plaster, trim paint, cloth (plain weave, linen and wool plaid) and paper, including a US letter sheet.
- Surfaces can now stand in a real place: under a sky, in low sun, or in a photo studio whose lit panels show in shiny things. A new finished page shows an open sea at golden hour.
- Water can take raindrop rings and soft reflections of lamps, and a page can make rings where someone presses or drags.
- A page can have its surfaces made ready in the background, so it no longer freezes for a moment the first time someone visits.
- `paint-kit export` turns a swatch into tiling colour, surface-direction and roughness pictures you can use outside the browser, and a new check catches a bad export before you use it.

### Details

- New lights: `lights.sky`, `lights.sun`, `lights.studio` and `lights.artistSky`. `materials.paper` takes a `varnish` that mirrors them. New field: `fields.ocean`.
- New bar: `15-golden-sea`. Bar 01 gained a day window and a built-in reading light, bar 05 mirrors a sky, and bar 10 has the studio and the varnish.
- `gate` can run a part: `--checks`, `--seeds`, `--views`, `--schemes` and `--laws`. `--gl metal` draws on the GPU as a preview, and never counts as a pass.
- Swatch pages and `swatch.json`, with plain, wood, plaster, trim paint, cloth, linen, wool plaid, page-edge and letter (written and blank) swatches. New fields: `fields.wood`, `fields.plaster`, `fields.brushed`, `fields.weave` (yarn-dyed setts, named yarns, full floats) and `fields.pageEdges`.
- Seamless tile noise and a field-tiles contract; the engine gains an export pass and a reduced model.
- `paint-kit export` writes colour, normal and roughness pictures that follow the view's aspect; a sheet with text that does not tile exports as a PNG colour picture. JPEG quality is set per swatch, with a stated reason.
- `materials.picture` shades a surface from an exported picture set.
- The export check relights the pictures against the live swatch, with per-picture seam limits, named-reason faults and planted faults that must fail. Each swatch is read at the scale of its own detail.
- Paper keeps its coarse tone on a sheet of real size, and has a colour-led option, as matte has.
- `fields.water` takes `rain: { amount, size? }`: raindrop rings that bend the mirror, the floor and the caustic. `materials.water` takes `soft` (0..1): a surround's reflection blurred by ripples too small to draw. Both are off by default, and a page without them compiles as before. Test page: test/pages/water-rain.
- `fields.water` takes `touch`: rings where a page places them, at most 8 at once. `canvasToSheet` gives the water point under a canvas point.
- `prepare(host, options, d?)`: `paint` for a host with every shader of the first draw built in a worker (`blob:` address), as a promise of the painter. Painters asked for together are all built before the first one draws. `FieldRuntime` takes an optional `build(sheet)`. `paint` builds as before. Test page: test/pages/host, prepare.test.ts.
- Publish: the swatch library ships with the kit.

## 0.1.2

### In plain words

- `paint-kit init` sets the kit up in your own project.
- The checking server can now open a page that lives outside the kit.

### Details

- Add `paint-kit init`, and let the gate serve a page outside the kit.
- Palette findings name an outside page's file by its full path.
- AGENTS.md and the README describe `paint-kit init`.

Earlier versions are listed on the repo's GitHub tags.
