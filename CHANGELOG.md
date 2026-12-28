# Changelog

Each version starts with a short list in plain words, then the details. At release, rename
"Unreleased" to the new version number.

## 0.3.0

### In plain words

- The checks no longer say "passed" about something they did not measure, and they look in more places. A page that passed before can now read `partial` or fail; the line says why.
- The open sea follows its wind: a light wind gives ripples, a strong one long, steep waves. At 10 m/s it looks as before.
- Metal, glass, foil and film no longer flicker when the camera moves, and a round metal highlight is as wide as you ask. If you use round metal, the details give the number that keeps your picture.
- Words printed on a surface follow the page: turned, scaled, changed or scrolled words are drawn as the page shows them, but for a few cases that REFERENCE.md names.
- Pages do less work when only the light moves. Six parts that no finished page of the kit used are gone; the details name them.

### Details

Run `paint-kit init` again on your site's folder after the update. Some checks ask the engine copy there for what is new.

What can change a page you have:

- Removed, because no bar, swatch or check of the kit used them, only their own tests: `Material.moments` (with `__paint.slopeMoments` and `stats().prep.moments`), and the exports `WATER_ABSORB_MEAN`, `absorbGoal`, `absorbCoefficients`, `absorbTransmit` and `glowPeak`. A material of your own that set `moments: true` now draws as it does without it.
- `materials.sheen` at `anisotropy: 0`: `roughness` is now the highlight's width on the same scale as with a streak. For the same picture as before, set `roughness` to `sqrt(2 / (128 - 120 * old))`: 0.1 becomes 0.13, 0.3 becomes 0.15, 0.5 becomes 0.17, 0.7 becomes 0.21. A sheen with `anisotropy` above 0 draws what it drew.
- `materials.sheen` with no `anisotropy` given is round, and shows its highlight. It drew none before.
- `materials.sheen`, `glass`, `foil` and `film` under a perspective camera: the brushing lines, the etch and the grain are drawn in full only where one spans 8 pixels or more, fade below that, and are gone at 2.5. What sheen and glass leave out widens the highlight with its light kept. A half-pixel turn changed the far part of a polished plane by 9.3 levels of 255 and now by 0.1. Pages without a camera draw what they drew.
- Ink on `materials.denim` and `materials.sheen`: the highlight is round and as wide as on every other material (`INK_ROUGH`). It took the cloth's or metal's streak.
- Printed ink on `materials.glass` is opaque: it stops the light behind, as ink on paper does. The light came through it before.
- A round highlight stops where the surface turns away from the light, as a streaked one did. Under a low sun the far sides of pool waves lose a glint they should not have had. No bar shows it.
- `fields.text` follows CSS `rotate`, `scale` and `transform` in the page's plane, on the element and every box round it, also when the canvas is inside that box, and reads again when a CSS transition ends. It also follows `font-kerning` and `font-variant-caps`. The words of `swatches/letter_written` now lean 0.6 degrees, as its page asks.
- `fields.ocean`: `wind.speed` takes 1 to 14 m/s and throws for any other, where it took any speed above 0 and drew the 10 m/s sea. The waves' length and steepness follow published measurements. In a light wind they stand lower than in a fully grown sea. REFERENCE.md, "The wind".
- `fields.weave`: with the "fine" yarn, the threads' height, twist and slubs now follow the thread's width. At 128 threads the cloth was twice as steep, at 32 half as steep. Cloth at 64 threads is unchanged.
- `fields.text` lays its words out again when the page changes their text, `class` or inline `style`, or scrolls a box they are in.
- An option of a material, a light or a field that is not a number (one left out or misspelt becomes that), and a uniform of a material or a light, is refused by name when the paint starts or is set. It drew garbage, and said nothing. Two are not refused: a halftone's `cell` or `grow` becomes the smallest one, and a touch on the water is passed over.
- A key or a sun with `dir: [0, 0, 0]`, and a lamp that aims at its own place, are refused by name.
- `fields.ocean` no longer throws on `waves`, `patch`, `chop`, `cascades` and `size`, nor `materials.water` on `foam`. They are ignored.
- `lights.throughWater` refuses a light with a `gobo`, a `bounce`, a `behind` or a lamp's `scatter`, an ember, and a whole sky or studio. Before, a gobo or a bounce could stop the page with a shader error, and the other parts were dropped without a word. It takes a sun, without the disc. The caustic of a key that follows the pointer now follows it too.

The gate and its checks:

- `relight` reads highlight, iridescence, falloff, tint and caustic for each front light of its kind in turn. It read the first one only.
- `banding-grain` also reads down the page, with a limit of its own (`banding.maxRunDown`). It read across only.
- `palette` also scans `.mjs` files and the modules a page imports by path from outside its folder. On a page with no `bar.json` it reads the scripts, shaders and stylesheets the page loads from its own folder, where it read only the html. It is partial when the page's file cannot be found.
- `text-contrast` fails on a `bar.json` selector that matches nothing on the page, is partial when none of the declared text shows, scores see-through text as it looks, and leaves out text that is not over the paint.
- `detail` looks closely at a swatch through `__paint.closeUp`. The page it opened before was larger than a browser draws, so large swatches were read at the wrong scale.
- `flash` reads the first seed at full size and the others at half size. One over the limit at half size is read again at full size, and that reading decides.
- `--schemes` and `--laws` narrow `detail` as well as `relight`.
- Every check holds a pass back to `partial` when it gives no number, or one that is not finite. A law and `export` also do so when a count is 0 or a list is empty, and a law when a set it judges is under the pixel floor the other sets already had. REFERENCE.md, "What a pass has measured".
- `render` is partial on a declared material that draws no pixel and on a `fields.text` that finds no words or prints none, and fails on a pixel or sheet texel that is not a finite number. It reads every view and both colour schemes for this.
- `detail` is partial when relight measures the page at its own detail and not at detail 0.
- `gate` ends in `nothing measured` when every check was skipped, and `gate --all` with no page to run exits 1.
- `still` gives a page no pointer events, so a stray one no longer fails a sound page. It waits up to 5 seconds for a slow page's first frame.
- `export` is partial on a swatch with no key light to move.
- The relief law's floor for an open sea goes with the wind the page declares. At 10 m/s it is what it was.

The engine:

- A paint that fails to start, or a `set` that is refused, gives back what it took. The page keeps its fallback or its last picture.
- `window.__paint` gains `defer`, `flush`, `info` and `closeUp` (REFERENCE.md, "The debug hook"). `FieldRuntime` and `Material` take an optional `local: true`, which lets a close-up draw only the part it shows.
- `__paint.fields()` gives a text field's `selector`. `__paint.linear` on a standalone page gives a value that is not a number as it is, where it gave 0. A host's picture is unchanged.
- A live frame draws the fields only when one of them would draw something new. `FieldRuntime` has an optional `still(t)`; a field of your own that leaves it out is drawn on every frame, as before.
- Fields with the same shaders share one program per context. It is given back when the painter goes.
- In a host, new fields or a new seed no longer send the visitor's pointer and tilt back to rest.
- `HostDraw.camera`: where `eye` is not the centre of `invViewProj`, the matrix's counts. Before, the picture slid.
- A material of your own that names its `MatOut` something other than `m` now gets the blurred reflection it asks for.
- Tile fields wrap every thread, pore and leaf number with `pkWrap`, so the first one of a repeat cannot take the last one's number on a graphics chip that rounds a division up.

Work on the kit:

- `pnpm test:pages` opens each page at its first seed, and `pnpm test:pages:release` at every seed. `pnpm test:changed` picks about two minutes of page tests near a change. The page tests pass on a Linux machine with four cores and no graphics card.
- Three scripts of one use are gone: `film-readings`, `flash-frames` and `parity-bar15`.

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
