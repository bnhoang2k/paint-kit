# paint-kit: instructions for coding agents

Follow these steps for any web surface you paint in WebGL2: paper under a lamp, denim, halftone
dots, water, glass. A surface is the thing the light falls on: a material, lit by lights, drawn
from a field, with colour from the page. Never pick a number so that a check passes. Measure it,
cite it, or ask the person.

`REFERENCE.md` lists every field, material, light and hook member. `bars/INDEX.md` lists the
finished pages. Both are the source of truth for names: do not guess an option.

## 1. Name the surface and its laws

Write down what the surface is, what it is made of, and what light falls on it. Then name the
laws it must obey. A law is one thing real light does. Each light and material declares its laws,
and the `relight` check tests them:

- relief: moving a key light changes the shading where the surface has relief. A sea has its relief in its waves, not
  in its sheet: a page with an ocean field and a flat sheet is read by the waves' rms slope (`relight.minSeaSlope`)
  instead of the sheet's height range. A swatch is read by the slope of its own normal (`relight.minSwatchSlope`), not by how
  high its sheet stands, so a sanded board and a sheet of writing paper pass with no claim. A smooth material whose detail
  is in its colour (a sanded, oiled board, writing paper) says so: `materials.matte({ colourLed: "<reason>" })`. It excuses
  the page from no law. It only makes the detail check read the unlit colour picture, at the scale of the swatch's own dial
  structure (`tile.detailScaleMm` / 4 mm per pixel). REFERENCE.md, "Colour-led materials".
  Swatch-scale targets (a swatch, `tile.metres`) read their own render blank-frame and relight frame-change limits (`render.blankStdSwatch`, `relight.reliefDiffSwatch`, `relight.reliefRawFloorSwatch`, set by the gap rule from the kept swatches and their faults; REFERENCE.md "Swatch-scale limits"); bars read the plain keys.
  A swatch's colour picture is a JPEG. Only a sheet that does not tile and carries text whose strokes JPEG blurs may declare a PNG colour picture in swatch.json (`export: { colorFormat: "png", colorFormatReason }`, refused on a repeating tile or with a blank reason); the export then writes `<name>_color.png` and the sidecar says `color: "png"` (REFERENCE.md, `paint-kit export`).
  A paper swatch's paint passes its size, `metres: TILE.metres` (the swatch.json `tile.metres`): paper then sizes its fibre in mm, not in sheet pixels, so the fibre that ships at any `--size` is the one the checks read (REFERENCE.md, `PaintOptions.metres`). Today only paper reads it; on any other material it changes no pixel.
  Plain paint is the one declared way out of the relief law: `materials.matte({ plain: "<reason>" })`, on a swatch whose
  true-size structure is under the slope its picture can hold (trim paint's 20 um ridges on a 0.5 m tile read at 0.78 mm per
  pixel). It implies colour-led and also skips the export check's picture-slope floor, each with the reason on its line. A
  plain page whose slope is over either floor fails ("claims plain but has structure"). Every other check reads it as usual,
  the blank-frame floor included. REFERENCE.md, "Plain paint", says when it is honest.
- falloff: a lamp dims with distance (inverse square) and adds nothing outside its cone.
- highlight: a sheen highlight moves toward the light. Printed ink is print, not gloss: the check leaves it out.
  A grating's shine (foil's grooves) is placed by the grating equation, not the mirror direction, so it is
  left to the iridescence law.
- tint: a glow colours the surface it falls on and fades with distance.
- caustic: light through water forms thin lines that move over time.
- transmit: light from behind passes through glass, and the ground between tiles stays unlit. Paper that passes light
  has its own branch of this law: a light behind brightens the paper, printed ink gains less than bare paper, the gain
  goes with the light behind (at its level 0 the paper reads as opaque paper), and the bare ground round the sheet gains
  nothing.
- shadow: a raised surface darkens what lies under it on the far side from the light, the shadow moves
  the other way when the light moves, and nothing that is not raised casts one.
- iridescence: foil colour changes at each point when the light or the tilt moves and never when only time
  passes; under one key, foil of one groove at one grating angle shows one colour wherever it is, different
  grooves show different colours, and one groove's colour changes across a curve. Thin film has its own branch of this law: its colour changes when
  the key's angle off the eye changes and never when only time passes; equal thickness at equal angle shows one colour wherever it
  is, different thickness shows different colour, and turning the key moves the colour along the film's own thickness
  ramp. A tilt moves a film's highlight and does not shift its hue.
- burn: a burning front only advances, so burned paper never comes back; the same paper darkens once the front
  passes it, with the ember's light off; and the ember warms the paper ahead of the front near it, adds nothing
  beyond its reach, and the light it adds fades toward its reach. No light or material declares burn: a bar with
  `fields.burn` lists it in `bar.json`.
- fill: the sky (`lights.sky`, a gradient from horizon to zenith about the page's `up`) lights every surface, so where
  the key gives least, in its shadow, the surface takes the sky light's colour (with a warm key and a cool sky the
  shadow reads lower in OKLab b); with the sky's fill off that shift goes, and changing the sky's tokens changes the
  shadow's colour. No light declares fill: a bar with a sky and a key that casts lists it in `bar.json`.
- bounce: a key's `bounce` is its light returned by the ground below, in the ground token's colour. It goes when the
  key goes, its colour follows the ground token, and it falls on faces turned from the page's `up` in proportion to
  how far they turn (a face along up gets none, so a flat page under the default up shows none). No light declares
  bounce: a bar whose faces turn from up (a wall with `up: [0, 1, 0]`, a tipped card) lists it in `bar.json`.
- gobo: a key's `gobo` is a pattern (window bars or leaves) on a plane above the sheet. When the key moves, the
  pattern slides the way and as far as its height and the light's direction give; in its shadow the sky's fill
  remains; and with the key off no pattern shows. A key declares gobo when it has a `gobo` option.
- absorb: water takes red first with depth. Along a floor of one tone that deepens, each channel falls with depth by
  an exponential and red falls fastest; at no depth the floor shows its own colour. No light or material declares
  absorb: a bar whose floor deepens under `materials.water` with `absorb` lists it in `bar.json`.
- mirror: water mirrors the sky more as the view nears grazing, along Schlick's curve from the water's index, and the
  mirror goes when the sky's mirror goes; changing the sky's tokens changes what it mirrors. No light or material
  declares mirror: a bar with `lights.sky`, `materials.water` and a `tilt` option lists it in `bar.json`. On a sea
  (a perspective page with `fields.ocean`) the law reads the share against Schlick's curve averaged over the sea's own
  normals (`__paint.waterProbe`) with the page's air held at density 0, so a sea's waves are not read as a flat pool.
- ocean: the open sea's waves travel at the deep-water speed of their length, a seek replays the same frame, and the
  energy follows the wind's spectrum (none runs against it). No light or material declares ocean: a bar with
  `fields.ocean` lists it in `bar.json`.
- conserve: light is conserved below the horizon. Where a sky gives light below it (`lights.artistSky` with `below: "bounce"`),
  the sky below never exceeds the sky it mirrors (a ratio of at most 1 plus a small bound), it follows water's
  Fresnel curve against the angle below the horizon, on an even sky and on the page's own sky, and the sky meets
  itself at the horizon (at 0.05 degrees either side the two differ by about 1 - F, not a step). The light declares
  it only under `"bounce"`; a bar lists it in `bar.json` too if it wants the law named. It reads the engine's own
  sky through `__paint.surroundProbe` (partial without float render targets).
- sky: the sky (`lights.sky`, `lights.artistSky`) emits light and no light lights it. Doubling the sky's level
  doubles the dome, the fill and the mirrored reflection; the sky's own tokens set its colour; and the sun's disc and
  glow are the sun's, not the sky's. It needs a perspective camera with the horizon in frame. No light declares it: a
  bar with such a camera lists it in `bar.json`.
- footprint: far detail under a pixel's footprint is not drawn, and far water stays rough and bright. The far third of
  the frame matches the same page drawn at 4 times the size, and a half-pixel camera move does not make it shimmer.
  It needs a perspective camera. No light declares it: a page with far detail lists it in `bar.json`.
- reflect: a glossy slot reflects the surround (a studio's panels) as a mirror does. The reflection moves with the tilt,
  and a rough slot blurs it and keeps its light. No light or material declares it: a bar with a tilt and a studio lists
  it in `bar.json`.
- halo: a lamp's light in the air is centred on the lamp, moves with it, shows over bare ground and does not band. A
  lamp declares it when it sets `scatter`. Read under the ortho camera only (partial under a perspective one).
- haze: far surfaces fade toward the sky's colour by distance, whatever the surface (flat, striped or waves). The law
  draws the page with its air and with the air at density 0 (`__paint.setAir`), and per pixel reads the share of its
  own colour the air kept: ln of it is a line in the ray's distance from the eye, it falls with the sky at level 0
  (the air adds no light), it follows the sky's tokens, and when the camera tips it follows the distance and not the
  screen row. It reads every pixel the surface covers, past the sheet too where a field runs to the horizon (a sea);
  where the page's air changes too little over the tipped view to rise above the read error, that view is read at a
  named test density. No light declares haze: a bar with `air`, a sky and a perspective camera lists it in `bar.json`.
- headroom: in linear output, doubling a light's level doubles the light it adds, with no ceiling; light above
  white reads above 1.0; and the display frame is the linear frame put through the finish. Read through the linear
  read, so it needs float render targets (partial without). `lights.sun` declares it; a page that puts any other light
  past white lists it in `bar.json`. It is not bloom (stage-kit's `hdr-bloom` tests that).

A bar lists its laws in `bar.json` (at least one). The `relight` check tests those and every
law each light and material on the page declares: `bar.json` can add a law (burn) but never
excuse a part from one it declares. A
material the page writes itself (a custom `Material`, not one of `materials.*`) must also list
the laws it obeys in its own `laws`: the check tests them too and fails one that lists none.
A custom material with a gloss lobe (it sets `spec`, so the key's highlight lights it) is held
to `highlight` whether it lists it or not, so a highlight painted on, one that dims in place
when the light moves, fails. A flat sticker style is allowed if its light
and material still obey them. The detail dial (`detail`, 0 flat to 1 near-photo) changes only fine
structure (fibres, threads, ink spread). Macro relief stays at detail 0, so the page still takes
light.

## 2. Find the nearest bar

A bar is a finished page that passes the gate and that the owner kept by eye. `bars/INDEX.md` lists
each bar with what it fits and what it is wrong for. Pick the nearest and read its `notes.md`.

- **Copy:** the bar's shape fits. Copy its folder, change the content, keep its paint call.
  A bar copies its reference's mechanism and feel, never its layout, content, logo or colours.
  Adding a field, a light or a shape to the copied paint call is still a copy, as long as the
  bar's lights and materials stay; say what you added in `notes.md`. Changing the card's size, its lift or its groove pattern is more than content: the shadow and iridescence laws read them (see `REFERENCE.md`, shadow and iridescence), so read the gate's lines for those laws first. Keep `bar.json` and
  `notes.md`, and rewrite both for your page. Drop `study.md` (it describes the bar's reference, not your page) and
  `gate.test.ts` (the bar's own vitest wrapper around `gate`; a page outside `bars/` needs
  neither).
- **Build:** no bar fits. Compose from `REFERENCE.md` only, and tell the person that no bar
  covers this surface. If you write a material of your own, give it its laws (section 1) and say
  so in `notes.md`.

Rules every page follows:

- Colour comes only from the page's CSS custom properties, through `fromPage`. No hex, `rgb()`,
  `hsl()` or named colour in code. A GLSL `vec3` that is not a colour carries
  `// not-colour: <reason>` on its line, and so does a `uniform vec3` or `uniform vec4` that is not a colour. The palette check can also flag a colour word ("white") in a comment: write "pale" instead.
- Lights come only from `lights.*`. A page never writes its own light shader.
- Text stays in the HTML. Text the light must fall on carries `data-paint-ink`; the engine draws
  it into the sheet and hides the HTML copy while WebGL runs.
- The page loads the engine as `paint-kit` through an import map to `/dist/src/engine/index.js`.
  No bundler. Inside the kit that path is the kit's own build. In another project, run
  `node <kit>/dist/src/cli/paint-kit.js init <folder>` once, where `<folder>` is the folder the
  site serves at `/` (a static site's root, Next.js's `public/`). It copies the built engine to
  `<folder>/dist/src/engine`, writes the kit version to `<folder>/dist/paint-kit.json`, and prints
  these steps. Put pages under that folder, in it or in a folder of their own: the palette check scans the page's
  folder for its own files, and any module the page imports by path from outside it (a scene in a shared file is still the
  page's code), and skips the engine copy `init` wrote. Run `init` again after a kit update to refresh the copy.
- Take a `seed` (from `?seed=`) and feed it to the paint: every random number in a paint comes
  from it, and the gate runs each page at every seed in `bar.json`. No check requires that
  different seeds look different. Two pages that copy a bar must look different because of
  their own content, layout, palette and lamp, not because of the seed. Give `bar.json` at least
  two or three seeds, and look at them in the sheet (section 5).
- Without WebGL2 the page shows its ground colour and stays readable. Under reduced motion the
  engine settles its own clock to one still frame. Page code may read the media query only to
  skip its own motion, such as the pointer easing of a lamp (bar 01 does this and nothing
  else with it); it never settles the paint itself.
- Never dim or flatten a paint so that a contrast or banding check passes. The checks carry
  floors against that ("mud").

## 3. Say what the page is for

Write a `bar.json` beside the page. Required: `id`; `reference` as `{ shelfKey, title }`
strings; `palette` token names; `detail`; `seeds`; `laws`; how it moves (`alive`, either
`{ t0, t1 }` or `{ rests: why }`); and `beats`, a list of strings that say what the page does
in order. A page with no reference sets `shelfKey` to `"none"` and `title` to the request it
answers, plus the bar it copies. Optional: the text that must stay readable (`text.always`,
`text.lit`, two lists of selectors; the text-contrast check reads each element's text against the painted frame
behind it, never the element's own CSS background, and needs 4.5:1, or 3:1 for large text, at its worst tenth;
a selector that matches nothing on the page fails), `view` if it is not 960 x 600, `settle` if its picture
holds, `thresholds` (a map of name to `{ value, why }`), `motion` (`{ from, cited }`) and
`flash` (`{ pointer }`, a path of `{ t, x, y }` stops for a pointer-driven light), and `query`
(URL parameters such as `burnAt=0`, for a page that waits for a user: the gate and the sheet open it with them).
`kitOnly` (true or false, default false) says the page uses only kit parts: with it true, the `parts` check fails the
gate when any field, material or light is custom (a part the page wrote, or a kit part spread into a new object), and
names each. Set it on a bar that must stay a plain composition of kit parts (bar 15).
`views` lists named page queries with their own laws, for a page that changes under a query (a day mode that
swaps the lamp for a key): each is `{ name, query, laws }`, and `relight`, `text-contrast` and `banding-grain` run
once per view (see `REFERENCE.md`, "Views in `bar.json`"). A view's laws are the ones that hold in that view: never
list a law the view lacks, and never drop one to pass.
`src/bar.ts` (`loadBar`) rejects a malformed file and names the field. A threshold a bar sets
itself needs a measured value and a reason. A look value with no reference (emboss depth, cone
angle, lamp place) may be the builder's choice. Label it "builder" in `notes.md` with the
reason. Never choose it after seeing a check result.

## 4. Build, then run the gate

```bash
pnpm install
pnpm exec playwright install chromium
pnpm build
node dist/src/cli/paint-kit.js gate bars/<name>
```

`gate` takes a bar folder or a page `.html` file, inside `bars/` or not. A page outside the kit
must sit under a folder that `init` set up: the gate serves the nearest folder above the page
that holds `dist/src/engine/index.js`, and names `init` when there is none. A folder or a page
with a `bar.json` beside it runs at every seed in the file; a page with none runs once, at
seed 1.

A run of one seed takes about a minute; a page with three seeds can take nearly three, past a 150 s shell limit.
A sea page is slower: on bar 15 one footprint part (one seed, one scheme, `--laws footprint`) takes over 150 s, and
`--checks detail` takes 11 to 15 minutes per seed, because it reruns every law at detail 0. Split it with
`--schemes` and `--laws`, and run those parts in the background.
Run it in parts with the gate's own flags, and write no wrapper script:

```bash
node dist/src/cli/paint-kit.js gate bars/<name> --seeds 1
node dist/src/cli/paint-kit.js gate bars/<name> --seeds 2,3 --checks relight,detail
```

`--seeds` picks among the seeds in `bar.json`; `--checks` takes check names (below); `--views day` runs the
per-view checks in only that view of `bar.json`; `--schemes light` and `--laws relief` narrow `relight` and `detail` only. A
part ends its verdict with what it left out. The page passes only when every check passes at every seed.

For a fast look while you work (not a verdict), `--gl metal` or `PK_GL=metal` draws on the GPU: the gate prints `preview: ...`, ends with `preview` and exits 2, never `passed` (thresholds were measured on SwiftShader; REFERENCE.md, "GPU preview"). After a change to a shader inside the kit, `pnpm test:chip` draws the kit's own pages on a Mac's GPU and finds broken pixels that SwiftShader cannot show; it is not a verdict either.

The gate prints a `note` line first that names the page's parts from the kit (`materials.paper`,
`lights.key`) and its custom ones (a material, field or light the page wrote, or a kit part
spread into a new object). Then it prints one line per check, then `passed`, `partial` or
`failed: n`. A partial run is not
a pass: a check could not measure something, and its line says what (a declared material no pixel shows, a text selector that
matches nothing, a number that is not one). `nothing measured` (every check was skipped) is not a pass either. The eleven checks:
`render`, `palette`, `banding-grain`, `still`, `hygiene`, `relight`, `detail`, `text-contrast`
(only on a page with text), `flash`, `parts` (only on a bar whose `bar.json` sets `kitOnly`) and `export`
(only on a swatch, a folder with a `swatch.json`; see "Swatches and export" below).
Fix each failure, build, and run again. Each check runs at every seed in `bar.json`.

Host mode: a host that owns the WebGL2 context, the target and the clock (stage-kit) calls `paint(host, options)` with
a `PaintHost` and gets a `HostPainter`. Its `draw(t, d?: HostDraw)` draws into the host's rect. The gate does not run host
pages; `REFERENCE.md`, "`paint(host, options)`: host mode", holds the types and the rules (resize, rect, output).

`gate --all` runs every bar and control. A page under `controls/` is a control: an approved page
from outside the kit, which runs only the checks that judge the picture and prints
`control: quiet` or `control: flagged`. Gate results from headless Chromium are not speed. Judge
speed by eye in a real browser.

If a law check cannot read the page (no lamp to fit, no glass to find), stop and tell the person
what is missing. Never remove a light's law, a material's slot or a text selector to make a check
pass.

## Swatches and export

A swatch is a bar built to be exported as a tileable material for three.js: a folder with `index.html`, `swatch.json`
(a bar's `bar.json` fields plus `name` and `tile: { metres, repeat }`; `metres` is the short side's length) and `notes.md`. The view's aspect is the pictures' aspect: `--size` is the short side's pixels and the long side is `round(size x aspect)`; the sidecar adds `aspect` (long over short, 1 when square). A swatch with `repeat: true` must have a square view. `paint-kit export <swatch> --out <folder>`
writes its colour, normal and roughness pictures with no light in them; three.js lights them itself. `swatches/INDEX.md` lists the
swatches. A swatch follows every rule above, and its field builds only from `pkTileNoise` and `pkTileFbm` (with whole-number
counts per tile) so the pictures repeat.

The `export` check runs on a swatch only. At each seed it exports the set, relights it with the kit's own lights
(`materials.picture`, `src/checks/export-relit.html`) and fails when any of these fails:
- the relit swatch is off the live swatch drawn in the reduced model (`__paint.setReduced(true)`, what three.js can show):
  `export.meanDE` and `export.worstTenthDE`, an OKLab distance x 100 per pixel;
- the colour picture follows the light: `export.keyDrift`, the largest 8-bit difference between the colour picture exported at the key's two
  test positions;
- the relit swatch lost its relief (the `relight` relief law, read on the relit page; on a plain-paint swatch only its
  picture-slope floor, `relight.minPictureSlope`; a plain-paint swatch skips that floor and fails if it reaches it);
- a picture has a seam: `export.seam.<picture>` (one limit each for `color`, `normal` and `rough`), the largest mean over one column or row of the picture drawn with its tiling fields' domain shifted by half a tile minus the picture rolled by half a tile, in 8-bit levels (0 for a picture that tiles, at any contrast; skipped when
  `tile.repeat` is false).

A swatch whose camera is not the default ortho one, or whose lights the relit page cannot rebuild, gets `PARTIAL` with the reason (REFERENCE.md,
"The `export` check").

Its planted faults are `test/faults/export-00-plain-{baked-light,flat-normal,rough-inverted,seam,seam-edge}` and `test/faults/export-wood-{baked-light,flat-normal,rough-inverted,seam,seam-partial,claims-plain}` and `test/faults/export-wool_plaid-{jpeg-default,seam-sett}`, each of which must fail it at every seed and for its named reason
(`test/pages/faults.test.ts`). `node scripts/measure.mjs --out <cells.json> --only "|export|"` reads the numbers behind the export
thresholds. A swatch may override a threshold in `swatch.json` `thresholds` with a measured value and a reason. Never loosen one to
pass a row.

## 5. Look at the surface

The gate checks numbers. It cannot tell whether the surface looks made. After it passes, render
the sheet and read it:

```bash
node dist/src/cli/paint-kit.js sheet bars/<name> --out <folder of the page>/sheet.png
```

For a bar with `views`, add `--view <name>` to draw the sheet with that view's query. Write the page's own sheet into its folder. `sheet.png` shows seeds 1 to 3, light and dark
palettes, detail 0, 0.5 and 1, and two test positions of light 0. The label "key A" and "key B"
means those two positions, whatever light 0 is: for a page whose only light is a lamp, they
are the lamp's two test positions. A light 0 with no test positions gives one cell per detail,
labelled "key n/a". No bar commits its sheet (`bars/*/sheet.png` is git-ignored), so render the nearest bar's sheet to a scratch path
and compare the two. Look for painted-on light (a glow that does
not move with the light), smooth plastic, a gradient wash, and detail that shows only at
detail 1. Fix what looks wrong, then gate and sheet again. The owner judges the look in a live
browser; the checks catch faults, not beauty.

## Changing the kit itself

These rules are for work on this repository, not on a project that uses it. Each check has
planted-fault fixtures under `test/faults/` that it must fail, and `test/pages/` holds the pages
the checks run on. A fixture that only turns an engine fault on is a `fault.json` naming the live
page and the switch (`src/checks/fault-page.ts`), not a copy of the page; a fixture is a page of
its own only when the page itself is what is wrong. A new check or a changed threshold needs a
fixture that fails it, a row in `test/unit/unmeasured-sweep.test.ts` when it is a law (a check never passes what it did not measure:
REFERENCE.md, "What a pass has measured"), and a recorded reason in `src/checks/thresholds.json`, with its `kind` and, when measured, its readings as fields
(`src/checks/limit-rule.ts`; `node scripts/measure.mjs --limits` prints where a limit and its readings disagree). Name a
limit in docs and tests; do not copy its number. Run `pnpm typecheck`, then the suites you
touched.

The page suite (`test/pages/*.test.ts`, `bars/*/gate.test.ts`) passes on a cloud machine (4 cores, no GPU, Linux) and on
a Mac: `pnpm test:pages` is the whole of it, the check before a merge. It opens each page at its first seed. Before a
release `pnpm test:pages:release` runs the same rows at every seed. A test takes its seeds from `seedsToRun`
(`test/pages/seeds.ts`), never from a list of its own.

While you work, `pnpm test:changed` picks about two minutes of page tests near what you changed and runs them (`--list`
only prints them, `--since <commit>` sets where the change starts). It is a first look, never the check before a merge. It
plans with the times in `test/pages/times.json`, and a whole run starts its longest files first by them: after a whole run
on a cloud machine, `pnpm test:changed --record` renews them.

`test/pages/limits.ts` sets how many tests run at once, from the machine's cores or the fewer a job queue gives (`HEAVY_CORES`), and stops a test that hangs. A test
sets no time limit of its own (`test/unit/page-timeouts.test.ts` fails it). A page test must not depend on one
machine. Make a page hold in any font, since Linux has other ones than a Mac. Keep a frozen reading once per kind of
machine (`recorded` in `test/pages/machine.ts`): the processor draws the pages, and its last bits differ between them.

A run ends with its slow tests. At the first seed, on a small cloud machine, it fails, by name, a test over 120 s, a
bar over 4 minutes (the price of a new bar) or another file over 5. Make it faster first: a test of one check runs that
check only, never the whole gate. If it must be slow, write its own limit and the reason in `SLOW`
(`test/pages/limits.ts`).

`pnpm test:pages:steps`
(`scripts/test-pages.mjs`) runs the whole suite as a series of vitest commands, each killed at 145 s (a command of one
slow test may run on) with its process group and its whole descendant tree (Chromium leads its own group). It saves
results in `node_modules/.cache/paint-kit/pages-runner.json`, so a re-run skips what passed and times again what broke a time limit. Results are discarded, with a printed line, when HEAD, the diff of
`test`, `src`, `bars`, `scripts` or the dist build time changed. A file that hits the cap is split: its tests run
in commands of at most 100 s of recorded time, each test matched by its exact name (a row of `it.each` has its own
name), and a test with no recorded time runs alone. Each test's time is kept in `pages-runner.durations.json` beside
the results. A run at every seed (`PK_SEEDS=all`) and one at the first share no results. The times outlive a discard and
`--fresh`, so the next run splits a slow file at once; they only plan the commands and never decide a result. Flags:
`--fresh` (start over), `--build` (run `pnpm build` once first), `--only <text>` (files whose path
contains the text), `--cap <seconds>`, `--one-cap <seconds>` (a command of one test), `--group <seconds>` (the group budget), `--jobs <k>` (run up to k commands
at once, and no more than `test/pages/limits.ts` gives, the longest first; a step that fails or times out beside others is run again alone at the end, and only
that solo result counts), `--steps <n>` (run at most n vitest commands, then exit 3 with
"run again to resume"; call it with `--steps 1` until the summary has no such note, so each call stays under a
150 s shell limit unless one test alone takes longer; in this mode a recorded failure is not run again until `--fresh`). It prints one line per step and ends with
`summary: n passed / n failed / n timed out`; a timeout is never a pass. On a 12-core Mac, `--jobs 3 --group 80`
ran the whole suite in 1 h 50 min:
three commands at once make each test about 1.3 times slower, and an 80 s group stays under the cap when slowed. It
ends with the slow tests and the limits a whole Vitest run has, and fails on the same ones. `--state` moves the durations file with the results. A change to the runner runs
`pnpm test:runner`: it drives the runner on a fake repo of sleeping tests, with no browser, in about 45 s.
