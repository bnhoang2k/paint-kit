# paint-kit: reference

Every export of `src/engine/index.ts`, which a page loads as `paint-kit` through an import map
(`{"imports":{"paint-kit":"/dist/src/engine/index.js"}}`). Units: "short-side units" means 1 is the
canvas's shorter side. Page frame: x 0 left to 1 right, y 0 top to 1 bottom, as fractions of the
canvas. Angles in degrees unless stated.

## The call

```js
import { paint, fields, materials, lights, fromPage } from "paint-kit";

const painter = paint(canvas, {
  seed: 7,
  detail: 0.6,
  palette: fromPage({ ground: "--ground", ink: "--ink", accents: ["--accent"] }),
  fields: [fields.sheet({ warp: 0.5 }), fields.text()],
  materials: [materials.paper()],
  lights: [lights.lamp({ at: [0.5, -0.2, 0.6], aim: [0.5, 0.6, 0], cone: 28, soft: 8, level: 1, kelvin: 3200 }), lights.ambient(0.08)],
  finish: { grain: 0.04 },
});
```

### `paint(canvas, options)`

The standalone call (a host passes itself in place of the canvas: see host mode below). Wires palette, fields, sheet, shade pass and frame loop to one canvas, installs `window.__paint`
and returns a `Painter`. Falls back to the plain ground colour without WebGL2. The pixel ratio is
capped at 1.5. The loop pauses while the tab is hidden and stops on a still frame under reduced
motion. URL overrides: `?seed=`, `?detail=`, `?t=` (start frozen at t seconds), `?nofloat=1`
(act as a device without float render targets).

### `PaintOptions`

- `seed`: number. Required. Every random number in a paint comes from it.
- `detail`: 0 to 1, default 0.5. Changes micro relief and fine colour variation only. The colour variation is
  zero-mean about the ground, so raising the dial adds texture without moving the page's mean tone.
- `palette`: a `PaletteSource` (use `fromPage`). Required.
- `fields`: `Field[]`. Drawn in list order; fields that write `rest` are drawn first.
- `materials`: 1 to 4 `Material`s. The index is the sheet's material slot.
- `lights`: `Light[]`.
- `finish`: `{ grain, halftone }`. Highlight shoulder, sRGB encoding and a half-level dither are always on;
  `grain` is seeded noise, default 0.04. `halftone` (`HalftoneFinish`, below) is the halftone screen after light;
  unset or `null`, no screen. `Painter.set` merges `finish` into the one in force, so `setGrain` keeps the screen and
  `finish: { halftone: null }` removes it.
- `up`: `[x, y, z]`, the sky's direction in the sheet's frame (x right, y up, z toward the viewer), default `[0, 0, 1]`:
  the sheet lies flat under the sky. A page that shows a wall sets `[0, 1, 0]`. Scaled to unit length; the zero vector
  throws a `RangeError`. The shade pass reads it as `uniform vec3 uUp`. `lights.sky` reads it (its gradient runs from
  the horizon to the zenith about it), so does a key's `bounce` (the ground below lies across it), and so does the haze
  (its horizon lies across it); on a page with none of them it changes no pixel. `__paint.up()` reports it.
- `camera`: `Camera`, the eye; default `{ kind: "ortho" }`. See "The camera" below.
- `air`: `{ density, metres }` or `null` (default: no air), how much the air scatters. `density` is per metre and
  `metres` is how many metres one short side is, so light keeps `exp(-density x dist x metres)` over a distance `dist` in
  short-side units (`airKeep`, `src/engine/glsl/air.ts`). It is a paint option, not a light's, because two things read it
  and neither can read the other: the haze (under a perspective camera, "The haze" below) and the lamp's halo
  (`lights.lamp`'s `scatter`). Under the ortho camera every pixel is the same distance away, so it draws no haze; it
  still feeds a lamp's halo. A negative or non-finite `density` or
  `metres`, or anything but an object or `null`, throws a RangeError starting `paint-kit: air` at `paint` and
  `Painter.set`. A paint with no air has no `PK_AIR` and its shade source holds no air code.
- `metres`: a number over 0, the sheet's real size: how many metres its short side is. A swatch passes its `swatch.json`
  `tile.metres` (`metres: TILE.metres`). Set, a material that sizes its micro structure in sheet pixels draws it at a physical
  size instead (`Material.glslMetric` and `glslMetricTiled`, reading `uniform float uSheetMm`, the short side in mm): paper's
  fibre and pulp (`materials.paper`, "On a sheet of real size"), so they keep their size in mm at any view, any detail-check
  close view and any export `--size`. Unset (every art page), the shade source is the one it was, byte for byte. Anything but a
  finite number over 0 throws a RangeError at `paint` and `Painter.set`; `Painter.set` keeps it.

### The camera: `PaintOptions.camera`

`Camera` is `{ kind: "ortho" }` or `{ kind: "perspective", eye, target, up, fovY }`, in the sheet's frame (x right, y up,
z toward the viewer; short-side units; the sheet's plane at z = 0).

- **Ortho** (the default) is the picture paint-kit has always drawn: every view ray is +z and each pixel sees the sheet
  point under it. An explicit `{ kind: "ortho" }` draws exactly what no camera does; its shade source holds no camera code.
- **Perspective:** a pinhole at `eye` looking at `target`; `up` is the screen's up (any vector not parallel to the view);
  `fovY` the full vertical field of view in degrees. The horizontal field follows the drawn rect's aspect, so a resize
  keeps the horizon at the same fraction of the height. The sheet becomes a plane the camera looks at: each pixel casts
  a ray and shades the point where it meets the plane (inside the sheet, the sheet there). `Surf.view` is the ray's
  reverse, so every material and light that reads `s.view` sees the real view. Surf gains `dist` (the distance from the
  eye), `foot` (the pixel's footprint on the plane along the screen's x and y, short-side units, from a ray
  differential) and `sky` (1 where the ray misses the plane); these three exist only under a perspective camera, which
  defines `PK_CAMERA` in the shade source.
- **Beyond the sheet's edges** the plane has coverage 0 (the ground shows), unless a field's shade chunk (`Field.shade`)
  defines `PK_FIELD_UNBOUNDED` (`#define PK_FIELD_UNBOUNDED` in its GLSL): then its coverage runs on to the horizon (the
  sheet's reads clamp to its edge). The define is page-wide: main()'s coverage rule is one line for every slot, so on
  that page every slot, not only the field's, reads to the horizon, each where the sheet's edge clamps it.
  `fields.water({ horizon: true })` defines it; no other kit field does.
- **Detail sized to the screen** (glsl/footprint.ts, perspective only). `float pkDrawn(float period, vec2 foot, vec2
  along)` is how much of a feature of that period (short-side units) is drawn: 1 where it spans 8 pixels of footprint or
  more along its heading, 0 at 2.5 or fewer, the smooth step u^2 (3 - 2u) between (the blind page's wave filter; builder).
  `foot` is `Surf.foot`; `along` the heading's cosines against the footprint's two steps. `mat2 pkFootprint()` gives
  the two steps as vectors on the plane and `float pkDrawnOn(float period, mat2 foot, vec2 dir)` takes a heading `dir` on
  the plane; `float pkDrawnRound(float period, mat2 foot)` reads a feature with no heading along the footprint's longest
  stretch. What a caller does not draw it keeps as slope spread (the water: `Water.v`, which widens its highlight with
  its light kept), so far detail turns into roughness, not a flat mirror. Paper's strands (each of its three layers,
  across and along) and pulp, and denim's abrash, fine streak and mottle, fade the same way toward their mean (zero-mean
  noise: the sheet's normal, the tone, the dye's base fade). Sheen's brushing lines, glass's etch and the grain of
  `foil` and `film` fade too. The slopes the first two held widen the highlight with its light kept; the grain's are too
  slight to. The brushing is about one sheet texel across and the others about three, so on a camera page they show only
  where the view magnifies the sheet: brushed metal elsewhere reads as a smooth, wider streak. Matte's tone variation does
  not fade: far away it flickers by 0.29 levels, under the footprint law's 1.212. The weave and thread relief that `fields.twill` and
  `fields.paper` bake into the sheet are filtered by mips instead, because a field program has no camera and keeps it
  that way (derive.ts, glsl/sample.ts). After the sheet changes, and only before a perspective draw, the engine derives
  at level 0 what does not average as stored: the warp share (denim's `smoothstep(0.7, 0.9, len)` of the direction's
  length) into the direction image's alpha, and each material's `derive` values (denim's cavity and crest of the local
  relief) into an RGBA8 image per material. Then it builds the mip chains of the sheet, the direction image and those
  images. A camera move over an unchanged sheet derives and mips nothing (`stats().prep` counts field draws, derives and
  mip chains). The shade pass reads every continuous value through `pkSheetRead` (`textureGrad` by the footprint's axes in
  sheet uv, times 1.6, the scale measured to track pkDrawn's fade; trilinear, no anisotropy); the slot and the shadow march read level 0
  (`pkSheetLevel0`); the normal's differences step by the footprint's extent, at least K texels. Denim mixes warp and weft
  by the filtered share in linear light. The rest image is never mipped and is read at its texel as before. The textures
  sample trilinear for the perspective draw alone and go back to nearest after it. What each channel averages to is the
  table under "The sheet". A mip keeps the mean surface and drops the slopes inside the footprint, so a rough surface shades smoother far
  away (water and the open sea hand theirs to the highlight and the reflection). Under the ortho camera none of it compiles, runs or allocates, and nothing is filtered. Test faults: `footprint-none` (pkDrawn returns 1), `footprint-dropped` (the water drops its spread), `footprint-unfiltered` (the sheet read at level 0 under the perspective camera: no mips). The `footprint` law reads them (Laws).
- **A ray that misses the plane** (above the horizon) has `sky` 1. With `lights.sky` on, the eye sees the sky there:
  the sky's own radiance along the ray (`pkSurround(-view)`), opaque and lit by nothing. The display output draws it in
  place of the ground (put through the finish), and the linear output writes it with alpha 1. With no sky light it has
  coverage 0: the display output draws the page's ground, and the linear output's alpha is 0. A ground shadow and an
  ember's light do not reach it either way.
- **The haze** (`PaintOptions.air` under a perspective camera; spec Behavior 28). The air lies between the eye and
  everything the ray meets on the plane, so the haze is the last step before the finish: after the coverage mix, the
  light added after it (`pkEmit`, an ember's) and the halftone screen (the air is between the eye and the print). On a
  pixel whose ray meets the plane (`sky` 0) the display output sets the composited colour to
  `col x keep + L x (1 - keep)`, `keep = exp(-density x dist x metres)` over the ray's `dist`. That colour holds the lit
  surface, the bare ground beyond the sheet's edges (coverage 0: the page's ground, hazed as the sheet beside it is, so
  the edge shows no seam in the air) and a surface's emitted light (dimmed by `keep`). The linear output lays the haze
  over its premultiplied pixel as a layer of alpha `1 - keep`: `rgb' = keep x rgb + (1 - keep) x L`,
  `a' = keep x a + (1 - keep)`. Composited over the host's scene `B` that gives `keep x (rgb + (1 - a) x B) +
  (1 - keep) x L`, the haze of the whole composite, so the scene behind bare ground is hazed too (bare ground alone
  reads alpha `1 - keep`). `L` is the sky light's radiance toward the horizon in the ray's direction: `pkSurround` along
  `horizonDirOf(dir)`, the ray projected onto the plane across `up` (it reads `uUp`, not +z), lifted `HORIZON_LIFT`
  (1e-4, as a sine) above that plane. The lift is there because `pkSurround` gives nothing at or below the horizon and a
  direction in the plane sits on that cut to within rounding, so the read would flip between 0 and the horizon's colour
  on a rounding error's sign. 1e-4 reads the limit from above: the horizon's colour plus 1e-4 of the zenith's
  difference, under a quarter of one 8-bit step, and about 800 times float32's rounding of a unit dot product, so the
  sign holds (unit rows read both the 0 at the horizon itself and the lifted value). At a ray straight along `up` the
  projection is zero and `horizonDirOf` returns up crossed with +x (with +y when up lies near x). So the haze follows
  the sky's tokens and level; with no `lights.sky` the haze only dims (`L` is 0), and with the sky at level 0 it only
  darkens. Air with no sky fades the far ground to black (`H` is 0), while a ray that misses the plane draws the ground
  unhazed, so the horizon has a hard edge: in the linear output the host scene behind goes from hazed to unhazed there. Fog is never a free constant (the teardown's first rule). A ray that misses the plane draws the sky (the
  dome, the sun's disc and glow) unhazed: its distance is infinite, and keep 0 would flatten the dome to its horizon
  colour. `lights.sun` is not in the haze (no light can read another): its disc and glow are added in the dome, unhazed,
  and its glow does not read `air`. The shade source compiles the haze only under `PK_AIR` and `PK_CAMERA` together
  (shade.ts `DISPLAY_HAZE` and `LINEAR_HAZE`). CPU twins for checks: `airKeep(air, dist)`, `horizonDirOf(dir, up)`,
  `hazeDisplay(col, keep, L)` and `hazeOver(rgb, a, keep, L)` in `src/engine/glsl/air.ts`.
- **Checks** (at `paint`, `Painter.set` and the hook's `setCamera`; each error starts `paint-kit: camera`): the eye equal
  to the target, an up that is zero or parallel to the view (its sine to the view not above float32's epsilon,
  2^-23), a `fovY` outside the open range (0, 180), a vector that is not three finite numbers, or an eye at or below the
  plane (`eye[2] <= 0`) throws. A degenerate camera is an input error, not a picture: a caller with an up that may
  follow the view passes another up.
- **What a perspective camera refuses** (at `paint`, `Painter.set`, `setField`, `setLight` and `setCamera`):
  `fields.text` throws `paint-kit: fields.text needs the ortho camera` (its ink is laid out at screen positions); a
  light that follows the pointer (a `pointer` hook, or a `follow` that is not 0: a key's or a glow's) throws
  `paint-kit: a pointer-following light needs the ortho camera`; `tilt.drive: "pointer"` throws `paint-kit:
  pointer-driven tilt needs the ortho camera`. A custom light whose `frame` moves it with the pointer without a `pointer`
  hook or a `follow` is not caught: give it a `follow` prop.
- **Each relight law reads a frame without the light that is not its own.** ctx.ts `LAW_TERMS` has one row per law and one
  column per term: `halo` (a lamp's `scatter`, light in the air round the bulb: on for the halo law alone, Task 27),
  `haze` (the page's `air`: off for falloff, tint, shadow and mirror, which fit the light a surface sends back) and
  `gobo` (off for relief, highlight and shadow). A new law does not compile without its row. ctx.ts `airRule` applies
  the row before a law reads, on both paths a law is read by: relight.ts `LAWS` (the gate) and ctx.ts
  `lawSchemeReading`, the direct path every `<law>SchemeReading` takes (scripts/measure.mjs).
  `restore()` and `lightBack` keep the row while they put a light back mid-reading. A page with none of the three terms
  reads as it would without the rule.
- **The relight laws under a camera** (spec Behavior 45: a law never passes unread). Each law reads the camera through
  the hook's `camera()`. falloff (its samples, aim and outside probe), tint (its two regions), shadow (the raised
  centroid at its height, the screen directions away from the light and of its move, and the march's predicted share as
  the frame's pixels on shadow texels; partial, naming the camera, when a shadow texel is out of frame) and mirror (each pixel's view, along the
  frame's columns, in place of a tilt) map their sheet points through the camera with one shared helper
  (`src/checks/laws/view.ts`); under the ortho camera it hands back each point unchanged, so ortho readings are the
  ones before. headroom reads whole frames and needs no map. relief reads the whole frame under the ortho camera and a
  host camera, and under a perspective camera only the pixels whose ray meets the sheet (`sheetPixels`): a sky pixel
  has no relief, but the sun's disc and glow move in it, so the whole frame would pass a sheet whose shading is frozen
  (the fault `sun-sheet-fixed`: the sheet reads 0 against 0.013, the whole frame 0.054 light and 0.109 dark, both
  passes; test/pages/sun's sheet reads 0.031 to 0.059 at seeds 1 to 3). Every other law maps frame pixels to sheet texels
  one to one, the ortho way, and under a perspective or host camera reads partial, naming the camera and what it maps
  (relight.ts `CAMERA_MAPS`), except sky, which needs a perspective camera (rays that miss the plane) and reads partial
  under the ortho camera, naming it. Under a host camera every law that needs the camera reads partial and names it.
  **relief on a sea (Phase 4 Task 4b):** a sea's sheet is flat (height range 0, at or under `relight.minRelief`), yet it has
  relief: its waves. A page with an ocean field and a sheet at or under that floor reads the sea's
  relief from `__paint.waterProbe` instead: the root-mean-square slope, `sqrt(mean of sx^2 + sy^2)`, over a 16 x 16 grid
  of cell centres of one 200 m square (the report's `metres` scales it to sheet units) at the paint time, with a footprint
  of 1e-4 m, far under every wave. It must be over `relight.minSeaSlope` (no unit; honest seas at 10 m/s read 0.130 to
  0.201 over seeds 1 to 3, detail 0 and the page's own, four instants; a sea with no waves reads 0: `test/faults/sea-flat`). A calmer sea is
  flatter by nature, so the floor goes with the slope the declared wind raises (`seaSlopeFloor`): 0.064 at 10 m/s, 0.024 at 3, 0.0055 at 1,
  0.082 at 14. The weakest honest reading stays 2.0 to 2.2 times over it at nine winds from 1 to 14 m/s (seeds 1 to 12, detail 0, four instants). The frame change (`relight.reliefDiff`) and
  the raw floor are read as for any page, over the pixels whose ray meets the sheet. A flat sheet with no ocean field, or
  an ocean the probe cannot read (no float render targets), fails as before. Gated page: bars/15-golden-sea.
- **A press on a slanted sheet**: `canvasToSheet(camera, at, size)`, exported from `paint-kit`, is the sheet point drawn at `at`
  (px from the canvas's top left) in a rect of `size` `{ w, h }` px, or null where the ray misses the plane. `camera` is the
  page's camera, or the draw's `HostDraw.camera` in host mode, or null for the ortho view.
- **Maths for checks and pages** (`src/engine/camera.ts`): `cameraRay(c, ndc, aspect)` (the ray through a point of the
  drawn rect), `hitPlane(origin, dir)` (where it meets z = 0, or null), `sheetToPixel(c, p, view)` (a sheet-frame point
  as a pixel, from the top left), `rayThrough(m, ndc)` (the ray from the shade pass's two uniforms, `cameraMatrices` or
  `sheetCamera`'s), `sheetCamera(h)` (a host's world camera in the sheet's frame). The shade pass casts the same rays
  from the same matrices.
- **Host mode:** the host owns the camera and passes a world camera with each draw (`HostDraw.camera`, see host mode's
  camera below). The painter's own camera stays ortho there: a perspective `PaintOptions.camera` throws `paint-kit:
  camera in host mode is the host's (HostDraw.camera), so PaintOptions.camera may only be { kind: "ortho" }` at `paint`
  and at `Painter.set` (an explicit `{ kind: "ortho" }` is allowed). The hook's `camera()` is `{ kind: "ortho" }` while
  no host camera is in force (no host draw has passed one, or the last passed none: that frame is the standalone ortho
  picture) and throws `paint-kit: camera() in host mode: ...` while one is: `Camera` cannot express a host's matrices.
  `setCamera()` always throws (`paint-kit: camera is not set through the hook in host mode: ...`). A relight law reads
  the camera through `camera()`, so under a host camera it reads partial and names it.

### `HalftoneFinish`: `finish.halftone = { cell, angle, ground, slots? }`

Halftone after light. After light (shadows included) and before grain, the shade pass screens the lit colour: each
cell of a square grid prints one dot of the lit colour on the `ground` tone (the bed), sized so the cell brightens as
the light grows. With l the lit luminance and g the bed's (Rec. 709 weights on the displayed colour, as
`fields.halftone` reads its source): a lit colour lighter than the bed prints a light dot covering (l - g) / (1 - g)
of its cell, its place between the bed and white; one darker than the bed prints a dark dot covering (g - l) / g, its
place between the bed and black, so it shrinks as the light grows. So brighter lit areas print more light, and moving
a light moves which cells show it. Past an area
of pi / 4 (a radius of half the cell) the dot is cut by its cell's edges, so its area stays exact up to a full cell.
One shading pass: the screen reads each pixel's own lit colour. `fields.halftone` screens a picture before the light;
this screens the lit result. The screen prints on the sheet only: under a perspective camera with `lights.sky` on, a pixel
whose ray misses the plane shows the visible sky, which no material draws, so no screen prints there.

- `cell`: grid pitch in CSS px; under 1 draws as 1.
- `angle`: grid angle, degrees anticlockwise from the x axis; 45 is the classic single-ink screen.
- `ground`: the bed, a ramp position (0 the ground token to 1 the ink token, `rampAt`). It is read off the ramp at
  each draw, so it follows a palette change. The ramp runs ground to ink in both schemes, so a bed on the ink under
  a surface on the ground prints light dots on dark ink in a light palette and a negative in a dark one: dark dots
  on light ink, which shrink where the light lands.
- `slots`: the material slots the screen prints on (indexes into `materials`), at least one; unset, every slot. A pixel
  of another slot keeps its lit colour, so a print can sit on an unscreened desk. An index that is not a material slot
  throws at `paint()`.

Printed ink (the sheet's ink channel: `fields.text` type and any field's picture ink) is never screened: type in a print
is solid line art. A pixel keeps its lit colour by its ink share, so a glyph's core is unscreened and its anti-aliased
rim blends. The sheet has one ink channel, so the screen cannot tell text ink from picture ink; both print solid.

Turning the screen on or off recompiles the shade pass; `cell`, `angle`, `ground` and `slots` are uniforms.
- `sheetScale`: the sheet's size as a fraction of the drawing buffer, default 1.
- `pointer`: `PointerOptions`, the engine-owned pointer that lights with `follow` read.
- `tilt`: `TiltOptions`, `{ max, drive }`: the pointer tips the surface (see Pointer, below). Unset: no tilt, and
  the page draws as before.

### `Painter`

- `set(partial)`: change any `PaintOptions` part at run time. Changing the material or light list
  recompiles the shade pass; changing a light's numbers should go through its props or a per-frame
  function instead.
- `dispose()`: release the GL resources and listeners.
- `maxTextureSize` (read only): the most pixels the GPU takes on one side of a picture, read once
  from the painter's own context. At least 2048 where WebGL2 runs; 0 on the fallback.

### `PaintStats`

What `__paint.stats()` returns: `p5`, `p50`, `p95`, `p99` (luminance percentiles of the canvas,
0..1), `frames`, `dpr`, `webgl`, `sheetW`, `sheetH`, `compiles` (shade-pass compiles), `settle`
(the page's settle time in s; 0 for none) and `prep`: `{ fieldDraws, derives, mipGens }`, the field draws,
derive passes and mip chains since the painter was made (a camera move adds 0 to each; an ortho
page's derives and mipGens stay 0).

### `paint(host, options)`: host mode

A host that owns the WebGL2 context, the target and the clock (stage-kit, or the test host in
`test/pages/host/host.js`) passes a plain object in place of the canvas and gets a `HostPainter`:

```ts
type PaintHost = {
  gl: WebGL2RenderingContext;
  framebuffer: WebGLFramebuffer | null; // the target paint-kit draws into; null is the default framebuffer
  rect: { x: number; y: number; w: number; h: number }; // paint-kit's box of the target, drawing-buffer px from its bottom-left
  dpr: number;
  float: boolean; // the target takes float colour
  output?: "linear" | "display"; // default "linear" when float, else "display"
  surface?: () => DOMRect; // the surface's box on the page, CSS px, read each time
  pointerElement?: HTMLElement; // the element whose pointer events drive the engine pointer
};
type HostPainter = Painter & { draw(t: number, d?: HostDraw): void; readonly settle: number };
```

- **No loop, canvas, fallback or reduced-motion read of its own.** paint-kit never calls
  `requestAnimationFrame`, never sets a canvas's size, installs no 2D fallback and no
  context-lost handler, and does not read `prefers-reduced-motion`. It draws nothing until the
  host's first `draw`.
- **`prepare(host, options, d?)`: the shaders built beside the page.** The first time a visitor comes, a browser can take
  a second or more to build a surface's shaders, and `paint` with its first `draw` holds the page for all of it. `prepare`
  takes what `paint` takes and gives a promise of the same `HostPainter`, ready when every shader its first draw needs is
  built; nothing is drawn meanwhile, so show a picture until then. Pass the first draw's options as `d`: a camera takes
  other shaders than the view straight down. It rejects with the error `paint` or that draw would throw. A worker builds
  each shader and the browser keeps it, so the page's own build of the same shader takes a few milliseconds, one to a
  task. The worker comes from a `blob:` address: a page with a Content-Security-Policy allows it with
  `worker-src blob:`. Where there can be no worker, or it stops answering, the page builds alone, still one to a task.
  Ask for every painter of a page together, before any of them draws: `prepare` builds all of them first. In Safari a
  surface that is drawing waits for each shader a worker is building. A context lost meanwhile still gives a painter
  (its draws do nothing): check `gl.isContextLost()`. A field a page writes itself with an `init` of its own joins in by
  giving `FieldRuntime.build(sheet)`; without it its shaders build at its first draw, as with `paint`.

  ```js
  const painter = await prepare(host, options, { camera });
  painter.draw(0, { camera });
  ```

- **The context.** `host.gl` must be a WebGL2 context; anything else throws
  `paint-kit: PaintHost.gl must be a WebGL2 context` (host mode has no 2D fallback).
- **The rect.** `host.rect`, `host.dpr` and `host.framebuffer` are read on every draw. The shade
  pass draws into `framebuffer` with its viewport and scissor at the rect, so no pixel outside the
  rect changes. The sheet is the rect times `sheetScale`; a new rect size or a new `dpr` makes a
  new sheet, and fields keep their state as on a standalone resize. The pixel ratio is the host's,
  uncapped. `host.output` and `host.float` are read once, when the painter is made: the output is
  fixed for the painter's life.
- **The output.** Linear output writes scene-linear light, premultiplied (rgb times coverage,
  alpha the coverage), with no shoulder, grain, encode or dither, and lays it over what the
  target holds with premultiplied "over" blending (`blendFunc(ONE, ONE_MINUS_SRC_ALPHA)`): bare
  ground (alpha 0) leaves the target's own content, and a `shadow.ground` (black at the share of
  light it takes) multiplies it by the share kept. The blending is set around that one draw and
  put back to the baseline's (off; ONE, ZERO) after it. Display output writes the standalone finish
  with blending off, replacing what is in the rect. The sheet's own float targets follow the context (`EXT_color_buffer_float`)
  and `?nofloat=1`, not `host.float`.
- **The clock.** `draw(t)` draws the frame at the host's time `t` in seconds, on fixed 1/60 s
  ticks: tick round(t / (1/60)). A forward draw steps stateful fields through every tick from the
  last drawn one, with no catch-up cap (a long jump costs one field step per tick), and the
  engine pointer and the tilt advance from where they are: along a pointer path set through the
  hook (`setPointerPath`) tick by tick, as a replay steps it, so one `draw(3)` equals 180 draws
  tick by tick; toward the live input otherwise. A backward draw replays stateful
  fields from the seed, and the pointer and the tilt from rest: the frame a fresh painter's
  `draw(t)` gives. `t` must be finite and at or above 0.
- **`settle`**: the largest field settle time in seconds (`PaintStats.settle`). Under reduced
  motion the host draws `draw(settle)` once; it equals the standalone page's reduced-motion frame.
- **GL state.** Every host-mode call that issues GL (`paint` itself, `draw`, `set`, `dispose`,
  the palette watcher's rebuild between draws, and every hook member that reads or uploads GL)
  saves the host's state, sets paint-kit's baseline, and puts every saved value back before it
  returns, also when it throws. Hook members that only read or set plain values (`tokens`,
  `laws`, `detail` and the like, `NO_GL` in `src/engine/paint.ts`) skip it. On a lost context
  the call runs with no save or restore: GL is a no-op there, and paint-kit stays quiet until
  the context is back. paint-kit does not rely on the host's own reset (three.js
  `renderer.resetState()`). Saved (`GL_STATE` in
  `src/engine/gl-state.ts`): the draw and read framebuffer bindings, viewport, scissor box,
  current program, vertex array, the array, pixel-pack and pixel-unpack buffer bindings, the
  active texture unit, the 2D texture and the sampler object bound on each unit a shade draw
  binds (0 to 2, then one per picture), the blend, cull, depth, stencil, scissor, dither,
  polygon-offset-fill, alpha-to-coverage, sample-coverage and rasterizer-discard switches, the
  blend function and equation (rgb and alpha apart), colour mask, depth mask, clear colour, and
  the pixel store flags (unpack flip Y, premultiply alpha, colourspace conversion, alignment,
  row length, skips, image height; pack alignment, row length, skips). The baseline is a fresh
  context's state: nothing bound (and no sampler on those units), unit 0 active, every switch
  off but dither, blending ONE, ZERO, FUNC_ADD, colour and depth writes on, clear colour 0, the
  pixel store flags at their defaults. The scissor stays off: only the shade pass's one draw into
  the host's framebuffer sets it, at the rect. Not saved (paint-kit never changes them, and its
  draws do not read them with depth, stencil and cull off): depth and stencil functions and
  masks, cull and front face, polygon offset values, blend colour, sample coverage value,
  uniform-buffer and transform-feedback bindings, and texture targets other than 2D.
- **Changes wait for the next draw.** `set(...)` and the hook's setters change what the next
  `draw` shows; nothing draws between the host's draws. A change that makes fields again (new
  fields, a new seed, the detail) replays them from the seed at the next draw. The hook's
  `setTime(t)` is a host draw at t. `draw` after `dispose()` throws.
- **The surface and the pointer element.** In host mode the canvas is the host's whole window,
  so three parts read the host's surface instead (`src/engine/surface.ts`): `fields.text` lays
  its ink out from `surface()`'s box, `fields.halftone` sizes its cell from that box's width,
  and the engine pointer and a pointer-driven tilt listen for `pointermove` on `pointerElement`
  (a pointer leave there is the tilt's leave) and map it to fractions of the box. A pointer path
  set through the hook (viewport fractions) maps through the box too. With `pointerElement` and
  no `surface`, the box is the element's own. With neither:
  - `fields.text` throws `paint-kit: fields.text needs PaintHost.surface or
    PaintHost.pointerElement in host mode`, at `paint` before paint-kit makes any GL object, and
    at a `set` or `setField` before the painter takes the new fields (it keeps drawing as before);
  - a light that follows the pointer (a `pointer` hook, or a `follow` that is not 0, at `paint`
    or a later `set`) throws `paint-kit: a light that follows the pointer (a pointer hook or
    follow) needs PaintHost.pointerElement in host mode`, also with a `surface` and no element;
  - `tilt.drive: "pointer"` throws `paint-kit: tilt.drive "pointer" needs
    PaintHost.pointerElement in host mode`;
  - `fields.halftone` sizes its cell from the rect's width over `dpr`, with no error.
  - A light is taken to follow the pointer when it has a `pointer` hook or a `follow` that is not
    0. A page-authored light whose `frame` hook reads the pointer with neither is not caught: in
    host mode with no pointer element it gets the pointer at rest, with no error.
- **The frame read.** The hook's reads take paint-kit's rect of the host's target as the last
  `draw` left it (no draw of their own: a second draw of linear output would lay its light over
  itself), so a change made through the hook shows in them after the next `draw`. `linear(x, y,
  w, h)` (CSS px of the rect: its buffer px over `dpr`), with linear output into a float target,
  reads the rect directly as float, rows top to bottom; it includes whatever the host has since
  written there. With display output, or an RGBA8 target, it draws the current state once in
  linear output into a float target of its own, as standalone, and with no float render targets
  it throws `paint-kit: the linear read needs float render targets`. `stats()` reads the rect
  (8-bit, or float display values 0..1 on a float target) and works in display output; with
  linear output it throws `paint-kit: stats() reads display light; a host painter with linear
  output has none (read it with linear())` before it reads anything. So in linear output
  `stats()` gives none of its other fields either (`frames`, `dpr`, `sheetW`, `sheetH`,
  `compiles`, `settle`): `info()` gives those without a read. A read of
  the target needs a single-sampled `PaintHost.framebuffer` (resolve a multisampled one first);
  a multisampled one throws `paint-kit: a host frame read needs a single-sampled
  PaintHost.framebuffer (resolve a multisampled one first)`, and a read that raises any GL error
  throws `paint-kit: the host frame read failed with a GL error (0x…)`, which also reports an
  error the host left pending before the call.
- **Quality.** `draw(t, { quality })` takes a quality from 0 to 1 per draw (default 1; clamped,
  so -1 draws as 0 and 2 as 1; NaN throws `paint-kit: draw's quality is a number from 0 to 1`).
  It spends on fine structure only, by leaving a loop early (each loop keeps its constant bound):
  the shadow march takes the nearest whole number to `40 x quality` samples, spread over the
  whole run, never under 10 (a quarter of `SHADOW_MARCH.steps`); the water's ripples run the
  nearest whole number to `6 x quality` of their 6 (2 at quality 0.3, none at 0). The swell and the
  sheet the fields write do not change, and the laws hold (test/pages/host/quality.test.ts reads
  relief, shadow and caustic at 0.3, and the shadow's reach); at 1 every loop runs in full, and a
  host painter at 1 draws the standalone frame. Under a perspective camera the footprint filter's lower edge rises from
  2.5 pixels per period at quality 1 to 5 at 0 (`mix(5, 2.5, quality)`; builder), so fewer far features are drawn and
  their waves are skipped; its upper edge stays at 8, so near detail is whole at every quality. That spend is an edge, not
  a count: an `#ifdef PK_QUALITY` block reads `uQuality` in a `mix`, the standalone line verbatim in its `#else`. The
  hook's draws (`setTime`) and reads use the quality of the draw they make or read: a hook draw
  gives none, so it is quality 1. Only a host painter's shade pass reads it: its source adds
  `#define PK_QUALITY`, which compiles `uniform float uQuality` and `int pkQualityCount(int full,
  int least)` (the nearest whole count to `full x quality`, kept within `least` to `full`); a
  standalone source never defines it, so those blocks are inert there.
  **Rule for every later quality spend:** write it as an inline `#ifdef PK_QUALITY` block in the
  shared GLSL that calls `pkQualityCount` for its count, keep the loop's constant bound with an
  early `break`, and leave what a standalone page compiles as it was (`test/unit/shader-text.glsl` shows each
  declaration and the pages that compile it). Never splice quality text into a source by string replacement.
- **The shade source's parts call each other in any order.** shade.ts `programSource` declares every function ahead of
  the parts. A surround (`lights.sky`, `lights.studio`, `lights.artistSky`) is one `SurroundGlsl` object
  (lights/surround.ts), whose members are all required. `test/pages/compile-matrix.test.ts` compiles every option and
  every planted fault's define; a new fault's define must change what one of its pages compiles.
- **The camera.** `draw(t, { camera })` takes the host's camera for that draw, in the host's world:

  ```ts
  type HostCamera = { eye: Vec3; invViewProj: number[]; model: number[] }; // 16 numbers each, column order (GL's)
  ```

  `HostCamera` is a pinhole camera: every ray starts at `eye`. `eye` is the eye's position in the world (where it is not
  `invViewProj`'s own centre, the matrix's counts); `invViewProj`
  the inverse view-projection, the host's clip space to the world, whose ndc are the rect's (-1..1 across
  `PaintHost.rect`, x right and y up, as the host's viewport set to the rect gives them); `model` the surface's model
  matrix, its sheet frame (x right, y up, z out of the sheet, short-side units, the origin at the sheet's centre) to
  the world, affine and invertible. paint-kit takes both into the sheet's frame through the model's inverse
  (`sheetCamera` in `src/engine/camera.ts`: eye = model^-1 x eye, inverse view-projection = model^-1 x invViewProj)
  and casts the rays a standalone perspective camera casts from the same two uniforms, so everything in "The camera"
  above holds per surface. A world camera with the identity model draws the frame the same camera draws standalone,
  pixel for pixel (test/pages/host/camera.test.ts). With no camera the draw is ortho. The hook's draws (`setTime`)
  reuse the last host draw's camera and model, so a reading after one (a law, a linear read) is of the view the host
  asked for; before any host draw with a camera they draw ortho. Their quality stays 1 (a hook draw gives none,
  above). Each draw's camera is checked before anything draws, so a refused draw draws nothing: an eye that is not
  three finite numbers, a matrix that is not 16 finite numbers, a model that is not affine (its last row 0, 0, 0, 1)
  or is singular throw, each starting `paint-kit: camera (HostDraw.camera)`. So do the two cameras the shade pass
  cannot cast, as it holds its uniforms in float32 and casts every ray from the eye: one whose sheet-frame matrices
  are not finite in float32 at the rect's corners (a near-singular model, whose inverse overflows float32, or an
  infinite far plane, whose far points are at infinity) throws `paint-kit: camera (HostDraw.camera) does not unproject
  to finite points in float32 ...`, and an orthographic projection (its rays are parallel, so they meet at no point:
  the inverse view-projection's third column, the centre of projection, has w 0) throws `paint-kit: camera
  (HostDraw.camera) is not a pinhole camera ...`. Give a finite far plane. A camera on a painter with `fields.text`, a
  light that follows the pointer or a pointer-driven tilt throws the perspective camera's refusals (above). An eye at
  or behind the surface's plane (sheet-frame eye z <= 0) is not an error, since a host's camera moves: every ray then
  misses (coverage 0, `sky` 1), with no NaN.
- **Pixel positions in the shade pass count from the rect's corner.** The engine sets
  `uniform vec2 uOrigin` (the rect's corner, buffer px; (0, 0) standalone) and gives
  `vec2 pkFrag()` (= `gl_FragCoord.xy - uOrigin`). GLSL a custom part adds to the shade pass (a
  material's, a light's, a field's shade chunk) reads the pixel's position through `pkFrag()`,
  never `gl_FragCoord`, so the same surface draws the same picture wherever its box sits. A
  field's own pass (its `draw`, into the sheet's targets at (0, 0)) keeps `gl_FragCoord`.

## The sheet

Fields draw into one off-screen image, the sheet. One shade pass then adds material, light,
colour and finish.

| Channel | Meaning |
|---|---|
| height | relief, in short-side units |
| coverage | 0 no surface (a cut, a hole; the page's ground shows there, unlit except for a light that `emits`), 1 surface |
| ink | 0 to 1 printed coverage (text, dots) |
| slot | which material shades this pixel |
| direction | a unit vector (thread angle, strip angle); a shorter length grades it |
| rest | where this point of the surface sat on the flat sheet (a moved surface) |
| param | a free 0 to 1 number per pixel; each material gives it its own meaning |

Blend rule, in field order: height adds, coverage multiplies, ink takes the max, slot, direction
and param overwrite where the field's coverage is above 0.5. A field that does not write coverage
counts as fully covering. Param reads 0 where no field wrote it.

A material reads param as `s.param` (a member of `Surf`, 0 to 1). The channel is the blue component
of the direction image, so a page with no param writer draws as before; a page that writes param
without direction allocates that image for it and still reports no `dir`.

- `Sheet`: the engine's sheet handed to a field's `draw`: the blended image `a`, its `out` layer, an
  optional `dir`, `outDir` and `rest`, `writesDir` (a field writes direction; false where `dir` only
  holds param), and `w`, `h`, `float`.
- `SheetChannel`: `"height" | "coverage" | "ink" | "slot" | "direction" | "rest" | "param"`. A field
  lists the ones it writes.
- `SheetSample`: a read-back of the channels (`height`, `coverage`, `ink`, `slot`, `param`, and `dir`
  when any field writes direction) on a grid or region. `param` is all 0 on a page with no param
  writer. `__paint.sheet()` and `sheetRegion` return it.
- `Target`: a WebGL render target (`tex`, `fbo`, `w`, `h`, `float`, `bind()`, `dispose()`), the
  type of the sheet's images. `mips()` builds its level chain from level 0 and `mipped(on)` sets its min filter to
  trilinear or back to `NEAREST` (the mip option; derive.ts calls them under a perspective camera only). A target
  nobody calls them on keeps one level and its nearest filters.

A carried field (`fields.sheet`, `fields.twill`, `fields.text`, a shape with `carried: true`) and
every material's texture read the rest position, so texture moves with a moved surface while the
light uses the moved surface's normal.

### What each channel averages to under a perspective camera

Under the perspective camera one pixel can cover many sheet texels. The shade pass then reads the mips that
derive.ts builds (see "Detail sized to the screen"), and a mip averages what is stored. The table says, for every
stored channel and every shade-side read, what the average means and why that read is right. "Filtered" is
`pkSheetRead` (glsl/sample.ts: `textureGrad` by the footprint times 1.6, trilinear); "level 0" is the stored texel
with no average. Under the ortho camera every read is the BASE read (nearest, one level), and none of this applies.
Every 8-bit encoding below but the rest offset's is affine per channel, so a mip of the bytes is the bytes of the
mean. The readings the rows quote were measured on the lab page `lab/footprint-baked/` against its 4 x 4 jittered
reference.

| Channel or read | Meaning | Encoding (float / 8-bit) | Under perspective | Why, and what it leaves |
|---|---|---|---|---|
| Sheet `x`: height | relief, short-side units | RGBA16F as is / `h * 8 + 0.5`, +-0.0625, dithered | filtered: main()'s read, the normal's four `heightAt` reads, sheen's 5 x 5 plane fit | Height is linear, so its mean is the mean surface. The normal's differences step by the footprint's extent (at least K texels), so the slope is the filtered surface's. What the mean drops is the slope spread, so a far rough surface shades smooth. |
| Sheet `x` in the shadow march (`shadowHeight`) | the surface a shadow ray passes | as above | level 0 | A shadow is a visibility test of the surface as drawn. A filtered height would lower ridges and move the shadow's edge with the camera. |
| Sheet `y`: coverage | 0 no surface, 1 surface | as is / as is | filtered: main(); glass's rim (8 reads) | A coverage averages: a footprint half on a hole shows half ground, and main() mixes ground and surface by it in linear light. Glass's rim reads it as "how much of the ring is off the glass", also a share. |
| Sheet `z`: ink | 0..1 printed coverage | as is / as is | filtered: main() (`s.ink`) and `inkAt` (printInk's feather, up to 2 texels along the fibre) | Ink is a coverage. Where the footprint is wider than the feather's 2-texel offset, both reads give the same mean and the feather vanishes, as it should below a pixel. printInk mixes the albedo toward the ink as the ortho path does (OKLab) where the read is at level 0, where the footprint resolves the ink, so resolved partial ink matches the flat page pixel for pixel (the owner's decision, a deviation from HO-1's linear-light wording). The linear mix (a half-inked footprint holds half paper's light and half ink's) fades in by the read's trilinear level, 0 at level 0 to 1 at level 1 and above (`pkSheetLod`). Both mixes are equal at 0 and 1. |
| Sheet `w`: slot | which material shades this pixel | as is / `(slot + 1) / 4`, decoded with a floor | level 0 (`pkSheetLevel0`) | An id does not average: the mean of slots 1 and 3 is 2, a third material. Slot boundaries: each pixel takes the slot of the texel under its centre, so the boundary is a hard line, one material per pixel, and at a distance it steps and can shimmer as the camera moves (part E's slot-boundary test). A material's derived values (next rows but one) average over its own texels only: the derive pass stores them times the dispatch's own-slot mask, the mask in alpha, and `pkDerivedRead` divides the filtered values by the filtered mask (fading to the level-0 texel, the pixel's own, under an own share of 1/8, builder from the 8-bit step). Denim's warp share, cavity and crest at a seam are then denim's (part F3: the far seam on the lab's cloth, against the 4 x 4 reference, light sky -1.78% to -0.07%, dark sky +4.93% to +3.19%). The normal: filtered heights spread the height step between two materials over the footprint, and a highlight does not average that linearly, so where the normal's footprints straddle slots (any of main()'s five filtered sheet reads stores a slot that differs from the level-0 texel's by over `PK_SLOT_MIXED`, half the 8-bit step, builder) its differences read level-0 heights over +-K texels, as the ortho path does (the driver's ruling in part F3; far seam dark glint +9.63% to +2.40%, mid +4.35% to +2.37%, light glint +1.39% to -0.30%, light sky -0.07% to -0.08%, dark sky +3.19% to +4.10%). Open: that line of 1-2 px keeps some shimmer (far seam shimY dark glint 1.30 to 3.54, light glint 1.23 to 4.92; A's 7.38 and 9.67); the dark-sky residual and the wider band (|q.x| <= 0.02, dark glint +5.16%) are not separated: the other continuous reads still average the neighbour's texels over up to one footprint, and the level-0 derived read alone put dark sky at +2.51% (part F3's diagnostic). Per-slot height storage is the structural fix, at twice the sheet for a 2 px line. A footprint whose slots average to its own id (slots 0 and 2 around 1) reads as unmixed. |
| Direction image `xy`: direction | a heading on the sheet (thread, strip); a shorter length grades it (the twill: 1 on warp floats, 0.6 on weft) | RGBA16F as is / `d * 0.5 + 0.5` | filtered: main(), one read; `s.dir` is the mean vector normalised, `s.dirLen` its length | Directed, averaged as a vector. Where one heading holds over the footprint (the twill: one heading per cloth) the mean keeps it, and its length becomes the share-weighted mean length. Where headings vary inside one footprint the vectors cancel: the length shrinks and the heading is the dominant one, or arbitrary where they cancel fully. Axial data (a heading and its reverse mean the same) cancels wrongly as a vector. Readers: sheen's brushing and highlight grain and every material's printInk flow take the mean heading. Foil's grooves are axial (the grating reads the heading through even functions), so foil derives its own (`FOIL_DERIVE`, part F3): the grade as a share, and grade x (cos 2t, sin 2t), whose mean is the axial mean; it reads the filtered grade as its diffraction share and runs the grooves along half the mean doubled angle (the mean vector's heading where that mean cancels). Lab heading test (0 / 90 degrees every 2 texels) against the 4 x 4 reference: far -11.24% to -6.64%, mid -9.32% to -0.47%, near -0.35% to -0.11%; one heading: within 0.14%. Open: where headings spread evenly (far) one heading per pixel cannot show both gratings' colours. Denim no longer reads the length (next row). |
| Direction image `a`: warp share | the share of the footprint that is warp | written at level 0 by `smoothstep(0.7, 0.9, length(d))` (sheet.ts `deriveShare`) / a byte | read at level 0 by denim's derive pass into its derived image (below), so it is filtered over denim's own texels | The smoothstep of a mean length is not the mean share (a 3/4-warp footprint has length 0.9 and would read as all warp); the share averages as a coverage. Denim mixes warp and weft colour by it in linear light. Unused before (the committed image held 1); without a written direction the share is 1. |
| Direction image `z`: param | a free 0..1 value per pixel | as is / as is | filtered, linearly | A linear value averages. A material that puts param through a curve derives the curved value at level 0 and reads that filtered value. Paper's scorch does (part F3, only when `scorch` is set): its derived image stores (1 - scorch(p))^3, the linear-light share the scorch keeps, and the camera path scales the OKLab lightness by its cube root (the lab's mixed-param far / mid / near against the 4 x 4 reference: -78.82 / -49.10 / -3.92% to +0.12 / -0.41 / -1.95%; a single param value moves +0.5%, the 8-bit store). Open: a film's thickness is linear in param, but its colour is the shade pass's interference for each light and the view, so it cannot be derived at level 0; a far edge of mixed thickness gets the colour of the mean thickness. |
| Derived image (`Material.derive`): denim's cavity, crest, warp share; foil's doubled-angle heading and grade (`FOIL_DERIVE`); scorched paper's kept share | denim's hollow shadow and rib-top wear, from the local relief; the share of warp; foil's axial groove heading and its grating share (the direction rows); the linear-light share paper's scorch keeps (the param row) | RGBA8 on both sheets, one per deriving material, written at level 0 after each sheet change: rgb times the own-slot mask, the mask in alpha | filtered over the material's own texels (`pkDerivedRead(u_$_derived, s.uv)`: filtered rgb over filtered alpha) | Each is non-linear in what it is derived from, so the mean of the function is stored, not the function of the mean: denim's cavity and crest in the relief (the cavity of the mean relief tends to 0.93 where the mean of the cavity keeps the gaps' 0.72 shadow, the dark-denim far band, EXP-001); foil's heading is axial, so its mean is the doubled-angle mean; paper's scorch is a curve of param. Open: the albedo is colour times cavity, a product of two separately filtered values. With the separate channels the dark-denim far band reads +0.38 to +1.36% against the 4 x 4 reference (it read +7.2 to +10.7% before them); joint filtering of colour and cavity was not built or tested. |
| Rest image: rest offset | where a moved point sat on the flat sheet, sheet px | RG of RGBA16F / each axis as a high and a low byte | level 0: `texture()` on a texture that is never mipped and stays NEAREST | Bytes of a split number must not be averaged (the mean of two high-and-low pairs is a third number). It places procedural texture (`s.rest`), which pkDrawn fades by the footprint instead. |
| Material pictures (`Material.textures`, water's `under`) and field-chunk textures (water's rise map and layer) | a picture or a field's own data | RGBA8 / as uploaded | `texture()` with LINEAR min and mag, no mips | Not baked sheet detail, out of this audit's scope: under a far footprint a detailed picture aliases. A follow-up if a page shows it. |

The passes that write the derived data read level 0 only: the warp share (`texelFetch` of the direction image) and a
material's `derive` (`textureLod(uSheet, uv, 0.0)`).

## Fields

`fields` is `{ shape, sheet, text, twill, halftone, reactionDiffusion, water, burn, ocean, wood, brushed, plaster, weave, pageEdges }`.

### `fields.shape({ glsl, uniforms?, frame?, writes, carried? })`

A formula, drawn by a fragment shader. Your GLSL defines `vec4 field(vec2 uv, vec2 q)` returning
(height, coverage, ink, slot): `uv` is 0 to 1, `q` is position in short-side units, centred.
Available: `uTime`, `uDt`, `uDetail`, `uSeed`, `uRes` (the sheet's size in device pixels),
`hash11(float)`, `hash21(vec2)` and `hash22(vec2)` (hashes), `snoise(vec2)` (simplex noise,
about -1 to 1) and `fbm(vec2, int octaves)` (summed noise), `sheetEncode`. `q.y` points up.
Channels the shape does not list in `writes` are ignored, so return 0.0 for them; a slot of -1
means "none". `uniforms` values are set again at every draw, so a change to the object you
passed shows on the next frame. `frame(t)` gives uniforms worked out from the draw's time, set over `uniforms`. A shape that writes `direction` also defines `vec2 fieldDir(vec2 uv, vec2 q)`. A shape that writes
`rest` (a surface that sways or lifts) also defines `vec2 fieldRest(vec2 uv, vec2 q)`: the uv where
the point now at `uv` sat on the flat sheet. A shape that writes `param` also defines
`float fieldParam(vec2 uv, vec2 q)`: the 0 to 1 value at that point, a fixed number or a per-pixel
formula, clamped to 0 to 1. It is written where the shape's coverage is above 0.5, and not where
`field` discards. `carried: true` draws it at the rest position, so its relief moves with the
surface; default false.

### `fields.sheet({ warp })`

A sheet of paper. `warp` 0 to 1 is a gentle macro warp that drifts slowly; fibre micro relief
scales with detail. Carried. Writes height and coverage.

### `fields.text(options?)` and `TextOptions`

Draws text from HTML elements into the ink channel, at their laid-out place. Writes ink only. Kind `ink`.
It lays the text out again when the page changes it: a new box size, font, window size or place after a scroll (of the
window or of an element inside it), and any change of the elements' words, `class` or inline `style`. A rule that changes
only the weight or colour of the words with none of these (a `:hover`, a class on a parent) is not seen.
Font, size, weight, spacing, kerning, small capitals, case and a CSS `rotate`, `scale` or skew (on the element or any box
round it, whether or not the canvas is in that box) are drawn as the browser draws them. A CSS transition or animation is
followed when it ends, not on the way. Text turned out of the page's plane (`rotateX`, `perspective`) is drawn upright, and
so is text inside an `<svg>`, placed by `offset-path` or in a vertical `writing-mode`. `font-feature-settings` and
`font-variant-numeric` are not followed: a 2D canvas has no such setting.

- `selector`: which elements. Default the `data-paint-ink` elements.
- `carried`: the words ride the moved surface. Default true. False keeps them at their HTML boxes.

### `fields.twill({ wales, angle, scale })` and `TwillOptions`

Twill cloth. `wales`: diagonal ribs per short side (48 puts one every 12.5 px on a 600 px side).
`angle`: wales' angle on screen, 63 is a right-hand twill. `scale`: 0 flat to 1 deep macro drape.
Writes height and direction (weft is marked with a shorter direction, 0.6).

- `GLSL_TWILL`: the weave as a GLSL chunk for a page's own shape field.
- `TWILL_RATIO`: the weave's aspect ratio (1.5).

### `fields.wood({ rings, figure, pores })` and `WoodOptions`

A flat-sawn oak top glued from `WOOD_LOOK.boards` boards, seamless across one tile (`tiles: true`), grain up the tile. Each board is cut
from its own log: on the cut, the radius at a distance X across the board from the pith line is sqrt(X^2 + d^2) (d, the cut's distance
from the pith), and the cut climbs through the rings along the board (grain runout), so the ring coordinate is year(radius / w) + M v. Its
lines nest into cathedral arches whose tips point along the board, with near-straight grain toward the board's edges; M is a whole number
per tile, so the board tiles along the grain, and the climb never stops, so no closed loop (a knot-like eye) forms. Each board's arches
progress unevenly: the climb is a seeded sum of harmonics (tips bunch and spread, arches broaden where it slows) and the pith line
wanders across the board (tips wander sideways, arches lean); the wander moves no radius at a tip, so it closes no loop. `rings`: growth rings
per tile at the mean ring width (240 is 2.5 mm on a 0.6 m tile). `figure` 0 to 1: how far the cut climbs (0 straight lines, 1 the full
`WOOD_LOOK.runout`). `pores` 0 to 1: open pores along the grain. Writes height, coverage and ink: the ink is the colour (each ring's
earlywood band, darker, against lighter latewood; pore dashes in the earlywood; a blotch, a streak, fibres) printed from the page's ink
token over its ground token; height is the latewood's faint step, pore dips and fibres. Pores and fibres are fine structure and ride the
detail dial; rings and figure stay at detail 0. Rings finer than about 2 px fade to their mean colour, and each pore is a line one
vessel wide (`WOOD_LOOK.vessel`, 290 um) that a pixel prints by the share of its footprint the line covers, so the mean pore ink is the
same in a 640, 1024 or 2048 px picture. The lengths in `WOOD_LOOK` are in tiles, set for a
0.6 m tile. The seed picks each board's log and the noise, so another seed is another top. Draw it with a colour-led
`materials.matte` (a sanded top is nearly flat). `WOOD_LOOK` holds the fixed numbers (`swatches/wood/notes.md`).

### `fields.brushed({ strokes, angle })` and `BrushedOptions`

Dried brush ridges on painted trim, seamless across one tile (`tiles: true`). `strokes`: ridges per tile across the stroke, a whole
number (250 is one every 2 mm on a 0.5 m tile). `angle`: the stroke direction, 0 (ridges run up the tile) or 90 (across it); any other
angle throws a named error, since a ridge at another angle has no whole count along both axes. Writes height, coverage and ink: the
height is the ridges (each a sine of a phase that climbs `strokes` whole cycles and wanders by a tiling noise, plus a weaker third
harmonic, with an amplitude that swells and fades along the stroke; a ridge finer than about 2 px fades out); the ink is the paint's
coverage over the ground token, falling a little where a faint ghost of the wood's grain shows through (and by fine fibres at the
detail dial), so the page's ground token (the wood) peeks through its ink token (the paint). `BRUSHED_LOOK` holds the fixed numbers
(ridge height 0.00004 tile, 20 um on a 0.5 m tile, builder) and `swatches/trim_paint/notes.md` the reasons. Draw it with
`materials.matte({ plain })` (below, "Plain paint"): at true size its ridges are far too fine for a 640 px picture to shade or tilt.

### `fields.plaster({ lumps, trowel })` and `PlasterOptions`

A hand-trowelled lime or gypsum plaster wall, seamless across one tile (`tiles: true`). `lumps`: lump cells per tile, a whole number of
at least 1 (4 on a 1.5 m tile is a base lump about 37 cm across). `trowel`: trowel-stroke cells per tile, a whole number of at least 1 (36
is one stroke about 4 cm across); a fractional or zero count throws a named error. Writes height, coverage and ink. Height: soft low
lumps (a tiling fbm, 3 octaves, 0.0033 tile = 4.95 mm scale), flattened inside flat patches (a tiling fbm mask) that sit a little proud,
the trowel's own strokes (one per cell, a seeded place, direction and strength hashed from the cell wrapped by the lattice, each reading its 3 x 3
neighbours so strokes overlap; a soft ridge up to 0.8 mm where a pass ends), and sand grain at the detail dial (1500 cells per tile, 0.3 mm
at detail 1, fading out finer than about 2 px). Ink: lime-wash mottle at three scales (50, 17 and 5.5 cm), printed in the page's ink token, which
the page keeps a little off its ground token. The kit gives a field no way to set roughness, so burnished patches' lower roughness is
not drawn (wave 2). `PLASTER_LOOK` holds the fixed numbers (`swatches/plaster/notes.md`). Draw it with the default `materials.matte`:
its relief is real, so `plain` is not honest; a swatch reads the swatch-scale floors ("Swatch-scale limits").

### `fields.weave({ threads, yarn?, warp?, weft? })` and `WeaveOptions`

A plain-weave cloth (linen, cotton or wool), seamless across one tile (`tiles: true`). `threads`: threads per tile in each direction, a whole even number of
at least 2 (64 on a 4 cm tile is 16 threads per cm); an odd, fractional or zero count throws a named error (even, so the over-under pattern matches
across the tile edge). Writes height, coverage and ink, and slot when `warp` is set. Height: warp threads up the tile and weft threads across it, each going over one crossing
thread and under the next; a thread is a rounded cross-section times its lift, with its own seeded thickness and slubs (a tiling noise along it).
The weave is the macro relief and does not scale with the dial; the detail dial adds fibre striations, fine ridges along each thread tilted at the twist angle. Ink: one faint seeded shade per thread.

- `yarn`: `"fine"` (the default: `WEAVE_LOOK`, lengths in tiles as `swatches/cloth` set them at 64 threads, 0.0055 tile = 0.22 mm thread height, 12
  striations per thread at 0.0003 tile; at another count its height, twist and slubs follow the thread's width), `"linen"` or `"wool"` (`WEAVE_YARNS`, lengths in thread pitches so a yarn keeps its shape at any count;
  `yarnLook(yarn, threads)` turns one into tile numbers, rounding every lattice count to a whole number per tile). A named yarn has its own code:
  - float shape: the over-under sine is raised to `liftPower` (under 1 holds a float high and dives at the crossing) and the yarn's width runs from
    `widthEnd` where it dives to `widthMid` where it rides on top, so each float swells in its middle and neighbours nearly touch;
  - colour inside the yarn, as ink (so the page's ink token is the darker fibre colour, printed over every yarn): a share per thread and its slubs
    (`toneInk`), a tone that wanders along the yarn (`heatherInk`, cells `heatherPitches` long) and the twist (`hatchInk`: one turn, or one ply, lighter
    than the next, slanting at the twist angle; `turnCycles` whole turns per tile and `plies` grooves per turn);
  - colour edges: which yarn's colour (slot and ink) shows is read at a point moved by fibre noise over `edgePitches`, so the edge between two yarns is
    ragged over that real width. A slot is a hard id, so this is an interleave of fibres, not a blend; filtering (mips, a distant view) averages it.
  Linen: a singles yarn, very uneven, short thick slubs, a light mottle. Wool: a full two-ply yarn with ply grooves (macro), fuzz at the dial, strong
  heather and twist in the colour. An unknown yarn throws. Rows: `swatches/linen_coarse/notes.md`, `swatches/wool_plaid/notes.md`.
- `warp` (a sett, `WeaveSett`): yarn-dyed cloth. The colour is in the yarn: the warp runs a repeating sequence of runs `[slot, threads]` (slot a
  material slot 0 to 3, threads a whole count of at least 1). At each point the yarn on top gives the slot, so where two runs of one colour cross the
  cloth is solid and where two colours cross it is a fine checker of both; a plaid, a check or a stripe is only a sett. The page gives one material per
  slot, each in its own `tone`, so every yarn colour comes from the page's tokens (the wool plaid: the ground and three accents, tones 0, 0.25, 0.5
  and 0.75, with the ink token kept for the darker fibres a named yarn prints). The sett's repeat must divide `threads`, so the colour closes on the tile edge; a sett that does not, an empty sett, a slot outside 0 to 3 or a
  count under 1 throws a named error. The field wraps each thread id by `threads` before the sett lookup.
- `weft`: the weft's sett, as `warp`; default the warp's (a balanced plaid). It needs `warp`.

Draw an undyed cloth with the default `materials.matte` under a pale, near-neutral ground token, so stage-kit's multiply tint gives the colour.
A yarn-dyed cloth has colour edges a few pixels apart, which the export's JPEG at 0.92 smears: `swatches/wool_plaid` declares a higher quality
(`export.colorQuality`, under `paint-kit export`).

### `fields.pageEdges({ leaves })` and `PageEdgesOptions`

The cut side of a book's page block seen edge-on, seamless across one tile (`tiles: true`). `leaves`: leaves (visible ridges) per tile, a whole number of
at least 2 (160 on a 6 cm tile is 0.375 mm a leaf); a fractional or too small count throws a named error. Writes height, coverage and ink. Height: each
leaf is a soft rounded ridge (1 - |2u - 1|^2) followed by a gap, with its own seeded gap (0.12 to 0.4 of the pitch), protrusion and slow lift along its length. The ridges
are the macro relief (up to 0.0045 tile = 0.27 mm) and do not scale with the dial; the detail dial adds paper-fibre roughness along each ridge (0.0003 tile = 0.018 mm at
detail 1, 1200 cells per tile). Ink: a faint seeded tone per leaf and dark gaps. Anti-alias rule: no transition is drawn narrower than about 1 px (each pixel is the mean
of 8 taps over a 1 px box along the leaf coordinate), so the live page and the exported pictures agree. `PAGE_EDGES_LOOK` holds the fixed numbers
(`swatches/pages/notes.md`). Draw it with `materials.paper()`; paper's fibre noise tiles under the tiled export (`Material.glslTiled`), and a repeating page's reduced
round-trip compare draws that same tiled text (shade variant "reduced-tiled").

### `fields.halftone({ source, cell, angle, grow })` and `HalftoneOptions`

Dots splatted into the sheet. Writes ink, and height (above detail 0.5 each dot adds a faint ink film). Kind `points`.

- `source`: a canvas or `ImageBitmap` whose luminance sets the tone, or a function called with the
  palette as CSS colours (`RampColours`) at init and on every palette change. The tone is coverage;
  dots print in the ink token.
- `cell`: grid pitch in CSS px, or a function of t (a timeline).
- `angle`: grid angle; 45 is the classic single-ink screen.
- `grow`: 0 a pale dot field to 1 full strength; a number or a function of t.

### `fields.reactionDiffusion(options?)` and `ReactionDiffusionOptions`

A Gray-Scott simulation, grown field. Writes height and coverage. Needs float targets; without them it draws nothing.

- `preset`: `"coral" | "cells" | "worms" | "spots"`. Unset, the seed picks one.
- `depth`: height per unit of the simulation's B, in plate texels. Default 18.

Settles after 300 ticks (5 s).

### `fields.water(options)` and `WaterOptions`

A water surface. Writes height only. It refracts what lies under it (`materials.water`) and shapes
caustics (`lights.throughWater`).

- `waves`: base wave crests per short side.
- `speed`: 1 gives a base wave a 2 s period; 0 holds the waves still (`rain` keeps its own time).
- `depth`: wave height, 0 still to 1.
- `settle`: where the surface holds under reduced motion, in s. Default 1.
- `floor`: depth of the floor, short-side units, or a function of t. Default 1. Sets the caustic focus.
- `ior`: refractive index, default 1.33.
- `shift`: offset of the floor pictures, `[x, y]` or a function of t.
- `rise`: `{ map, height }`: per-pixel floor height from the map's red channel times `height`.
- `layer`: `{ picture, rise, shift? }`: a lifted layer seen through the water at its own depth
  (`floor - rise`). `picture` holds tone in red and coverage in green. A negative rise reads as 0.
- `metres`: how many metres one short side of the canvas is, above 0. Unset by default. Required when a
  `materials.water` on the paint sets `absorb`: `paint()` throws a RangeError without it.
- `horizon`: under a perspective camera the water runs to the horizon past the sheet's edges. Default false. Its shade
  chunk then defines `PK_FIELD_UNBOUNDED`, which is page-wide: every slot on the page reads to the horizon (see the
  camera). Under the ortho camera it changes nothing.
- `rain`: `{ amount, size? } | null`: raindrop rings. `amount` in (0, 1] is the chance a patch of water takes a drop each
  1.1 s; `size` is the reach of the widest ring, short-side units, default 0.16. The rings bend what the water mirrors, what
  lies under it and its caustic, and keep their own time: `speed` and `depth` do not touch them. Unset by default, and a page
  without it compiles none of it. Each read of the surface then looks at 18 patches, and `lights.throughWater` reads the
  surface 8 times per pixel, so rain over a lit floor costs the most.
- `touch`: rings the page places, a list of `{ at, start, strength?, size? }`, or a function of t that gives one, or null. Read
  at every draw, so push to the list you passed; no recompile. `at` is the sheet point (`canvasToSheet` gives it, or null for
  a press on the sky, which draws nothing), `start` the paint's time in seconds, `strength` 0 to 1 (default 1, the strongest raindrop's), `size` the reach (default 0.24). A touch
  is the rain's own ring, lives 1.1 s, and works with `rain` set or not. The newest 8 alive are drawn, so in a fast drag a
  ninth cuts the oldest off at once, with no fade: space the rings out. One with no place or a bad number is skipped. The list is
  the page's: drop ended touches from it. Unset by default, and a page without it compiles none of it.
  `start` must come from the paint's own clock, not `performance.now()`: the paint's clock starts at 0 and stops in a hidden
  tab. In host mode it is the t you pass to `painter.draw`. Otherwise keep the t the function form is given:
  `let now = 0; fields.water({ ..., touch: (t) => { now = t; return touches; } })`, then
  `touches.push({ at, start: now })` in the press handler. Under reduced motion that clock rests, so a press shows no ring:
  do not push then, or the list only grows.
- Under a perspective camera the waves are sized to the screen: each wave is drawn by `pkDrawnOn(wavelength, footprint,
  heading)` and the share not drawn adds `(1 - drawn^2) x 0.5 x steepness^2` to the slope spread along each axis, split
  by the heading (0.5 is the mean of cos^2 over a period). The shade chunk's `waterAt(q, t, foot)` reads it; the
  two-argument `waterAt` draws every wave.

### `fields.ocean(options)` and `OceanOptions`

The open sea: analytic waves summed in the shade from the page's `seed`, 64 of them at 10 m/s. `{ wind: { speed, heading }, metres, settle? }`:
`wind.heading` radians from +x toward +y (waves travel downwind); `wind.speed` 1 to 14 m/s (another throws, naming the range):
how long, high and steep the waves are, see "The wind" below; `metres` metres per short side of the
canvas; `settle` seconds (default 2). Kind `grown`, not stateful (a frame is a function of t alone). It writes no channel,
so the sheet stays the engine's cleared layer (height 0, coverage 1): the surface reaches the shade pass only through
`pkWater` (Water GLSL), so every material that shades it reads its slope there. Today that is `materials.water({ body })`;
no light reads it (the sun, the sky and the ambient light take the material's normal). With the ocean on a paint,
`lights.throughWater` or `materials.water({ under })` throws `paint-kit: the ocean has no floor: use fields.water`.

The field allocates nothing and draws no random number. The list is computed on
the GPU in float32 from the seed uniform `uSeaSeed`, so `Painter.set({ seed })` changes it with no recompile: 64 waves
log-spaced 60 m to 3 cm, steepness 0.035 (0.042 under 1 m), heading spread `mix(0.45, 1.6, u)` about the wind,
deep-water dispersion, a raised sine (shape 1.2) on waves over 4 m. Each wave is filtered by the footprint along its own
heading (drawn where its length over the footprint runs 2.5 to 8; the slope variance it loses goes to the sample's
`spread`); gust patches (simplex noise, 70 x 260 m and 18 x 60 m) scale waves under 4 m by 0.55 to 1.4; waves under 1 m are
drawn at `mix(0.15, 1, detail)`, so macro relief stays at detail 0. It needs no float render
targets. Under the ortho camera the sea is read at one texel's footprint (glsl/ocean.ts: the material passes 0 there). The report is
`{ kind: "ocean", seed, ior, metres, wind }`: no grid (the `ocean` law reads the sea through `__paint.waterProbe`).
`analyticWaves(seed, wind)`, `analyticSample` and `analyticGust`
(src/engine/ocean/analytic.ts) are the float64 twin, with the hash rounded to float32. The GLSL `pkWaterAt(q, t, F)` takes
the footprint as a matrix in sheet units (columns along the screen's x and y); `pkWater(q, t, foot)` calls it with
`pkFootprint()` under a camera. Both set the globals `pkSeaP` (the rest point, metres) and `pkSeaFoot` (the
footprint, metres: the square root of the matrix's determinant). The probe and the twin agree, on SwiftShader (the software renderer headless Chromium uses), to 8.2e-5 m of height and 3.9e-4 of slope at worst within 0.3 m of the origin (16 points, seeds 1 and 2, t 0 and 1.5); the hash is bit-exact, and the difference is SwiftShader's sin and cos. Farther out it drifts (the fine waves' phase, up to 1000 rad at 5 m, multiplies the sin and cos error: slope 5e-3 at 5 m). The test's bounds are set by the gap rule from those readings: slope 8.0e-4 (a lambda 0.1% mutation of the twin reads 1.65e-3 at its weakest), height 1.3e-4 (a phase shift of 0.002 rad reads 2.0e-4 at its weakest; lambda 0.1% reads a height as low as 5.6e-5, so it cannot hold height apart). Two limits of the mode, both inherited from the accepted look: the seed is a float in the hash, so a very large seed collapses the hash (its 32-bit arguments lose their fractions) and the wave list stops varying with it; and the fine waves' phases come from the GPU's own float32 hash and sin, so a real browser's GPU may draw other fine waves than the gate's SwiftShader does (the long waves, the sea's look, agree).

**The wind** (`seaState`, src/engine/ocean/analytic.ts). The list above is the sea at 10 m/s, and at 10 m/s nothing in it changes.
Another wind takes the same list further or less far, so a wave keeps its length, heading and phase in any wind:

- The longest wave is 60 m x (U / 10)^2, to the nearest wave of the list, as a fully grown sea's peak wave grows (Pierson and Moskowitz
  1964): 0.6 m at 1 m/s, 15 m at 5, 118 m at 14. So 25 waves are drawn at 1 m/s and 70 at 14, and the cost goes with them.
- The waves over 1 m are steeper with the square root of the wind (Phillips 1985: at one wavelength their energy grows in step with the wind).
- The waves under 1 m carry what the longer ones leave of the whole slope variance, which grows along Cox and Munk's measured line,
  0.003 + 0.00508 U (1954).

The height from trough to crest of the highest third (four times the height's standard deviation) reads 0.10 m at 3 m/s, 0.33 at 5, 1.9 at 10
and 4.7 at 14. A fully grown sea's is 0.0246 U^2: 0.22, 0.61, 2.5 and 4.8 m, so light winds draw lower waves than old seas have. The range is
the winds Cox and Munk measured in. In more wind a real sea breaks and foams, and stands up against the sky, which this one does not: it shades
a flat sheet. Changing the speed on a running page (the hook's `setField`) can compile the shade again: the first wave is in its text.

The `ocean` law (bar-listed, src/checks/laws/ocean.ts) reads the engine's own water function, `__paint.waterProbe`
(height and slope, both times in one `__paint.waterProbeRows` call), on a 45 x 45 grid of one 200 m square (over 10 m/s, as many times wider as the longest wave is longer) at t and t + 0.5 s with a footprint of 1e-4 m (all 64 waves drawn
whole). It fits all 64 waves' complex amplitudes at once (Hann-weighted least squares onto each wave's cos and sin, on the
probe's height and slope rows). From the TypeScript twin it takes each wave's wavelength and heading (`analyticWaves`) and
the gust (`analyticGust`, a multiplier on the waves under 4 m); the steepness, the long waves' raised-sine shape and the
detail share are written in the law. It reads no phase from the twin. A plain per-wave projection leaks between aliased waves,
gusts and harmonics (0.016 to 1.9 rad per band on a noise-free twin), and the height rows alone left the fine waves too
weak on SwiftShader (the first version read the honest sea at detail 0 up to 0.86 rad in band 3), so the slope rows are used.
Four bands of 16 waves (quarters of the log spacing, 60 m to 3 cm; in another wind quarters of its own range, so of fewer or more waves). (a) each band's weighted phase advance fits
`omega(k) x 0.5` within its own limit, `relight.oceanDispersionAnalytic0` to `3`. Where two waves give columns in the fit's
own rows that agree over 0.9, the weaker (the law's own amplitude, steepness x the detail share / k, times the norm of its
column in the fit) is left out of (a) and the stronger kept; the line names
each cut wave with its wavelength, band and share of the band's weight. A band that reads nothing FAILS; a band with under half
its weight judged reads PARTIAL. (b) the frame at t is pixel-equal after a seek to t + 5 and back. (c) each band's share of the energy follows the share the formula gives
(steepness 0.035, 0.042 under 1 m, the wind's part, the detail share under 1 m; `seaWind` states the wind in the law's own words) within `relight.oceanSpectrumAnalytic`, and the share of the
energy that travels against its wave's heading (the two travel directions solved from the two times) is
under `relight.oceanAgainstShare`: the sea's direction as a whole. And each wave alone: every wave of bands 0 to 2 (60 m to 20 cm)
whose two directions can be split has its own share against its heading, |B|^2 / (|A|^2 + |B|^2), under
`relight.oceanWaveAgainst`. That share does not depend on the wave's size (about 0 honest, 1/2 frozen, 1 reversed), so a fine wave
is not drowned by the long ones, and it judges the waves (a) leaves out. It is read from two more probes at detail 1
(`ALONE_DETAIL`), whatever the page's detail, where every wave is drawn whole: at detail 0 the probe's error on SwiftShader was as
large as the finest cut waves (73% and 90% of seed 22's 0.61 m and seed 171's 0.64 m). A wave's speed and heading do not change with
the detail. The line names the waves (a) left out with their own share. (d) prints that analytic waves have no patch, so there is no
period to read a repeat at. The FFT grid's readings ((a) and (c) on its transformed grid, (d) on its patches' period,
`relight.oceanDispersion` and `relight.oceanSpectrum`) went with it on 2026-12-03.

Named limits:

- A bug the twin and the GLSL share in the gust, the hash, k or the heading is invisible to the law. The limits are set on
  SwiftShader, where the twin's wave list is the GPU's to float32 rounding; a GPU whose hash draws other waves reads garbage in
  the bands where they differ. An Apple M2 Max does: at seeds 1, 2, 3, 5, 6, 22, 30 and 171 it draws 1 to 4 of the 64 waves with
  another length or heading (each still in the sea's range), and 1 to 5 sound waves then read a share against their heading over
  `relight.oceanWaveAgainst` (seed 1: 0.7421, 0.6924 and 0.1901). Read with the 64 waves taken from that GPU's own shader, the
  worst share is under 0.0001 at each of those seeds, and a sea with every wave reversed still reads 1 (seeds 1 and 2). So the sea is sound there and
  only the law's list is wrong: judge a sea on SwiftShader.
- (c) compares shares of the energy, so a sea whose every wave is too steep or too flat by one factor passes it, and so does a sea that
  ignores a wind near 10 m/s: with the fault `ocean-wind-ignored` the law fails at 3, 5, 7, 8 and 14 m/s and passes at 12 (seeds 1 to 3) and
  at 11 and 13 (seeds 2 and 3). The steepness itself is held by test/pages/ocean-analytic.test.ts, which compares the probe with the
  TypeScript twin at 1, 3, 10 and 14 m/s.
- Two probe times cannot split a wave's two travel directions where |sin(omega 0.5)| is under 0.5 (`seaSplitWindows`): waves over
  56.2 m, 1.15 to 2.25 m, 0.333 to 0.465 m, 0.156 to 0.194 m, and shorter windows in band 3. A wave there is not judged alone.
  A kept one stays in (a)'s fit and its band's weighted mean, but on bar 15's seeds (below) (a) did not catch one such wave
  reversed or frozen: the band's mean stayed under its limit. Only a third probe time removes these windows.
- Band 3 (20 cm to 3 cm) is not judged alone: on SwiftShader its honest share read up to 0.49 (seed 52's 5.8 cm wave) and a
  frozen one, with the probe's error, down to 0.088. Band 3 is judged only as a band by (a), so one band-3 wave reversed passes
  the law at every detail (all 16 of band 3 at seeds 1, 2 and 3, at detail 0, 0.5 and 1); frozen, 14 of the 16 pass.
- So a wave (a) leaves out is judged by nothing when it lies in a window or in band 3. The line names each one with its share
  of its band's weight. On the twin, seeds 1 to 200 at detail 0.5 cut 32 waves; six of them are judged by nothing: seeds 23,
  55, 62 and 91 (1.41, 1.78, 2.00 and 1.82 m, band 1, 0.6% to 1.2% of its weight), seed 172 (0.44 m, band 2, 1.8%) and seed 146
  (0.185 m, band 3, 21% of its weight). Reversed or frozen, each one passes.
- Bar 15's seeds 1, 2 and 3 cut no wave at detail 0, 0.5 or 1: no wave is left out of (a). But one wave reversed alone passes
  the whole law for 23 to 25 of each seed's 64 waves: all 16 of band 3, and 7 to 9 kept waves in the windows (1.16 to 2.24 m and
  0.33 to 0.44 m). Frozen alone, 21 or 22 pass: 14 of band 3 and 7 or 8 in the windows. Every other wave, reversed or frozen,
  fails (twin, at each detail, the shipped limits; reproduce with `scripts/measure.mjs` kind `oceanAnalyticWide`).

### `fields.burn(options)`, `BurnOptions` and `BurnField`

A front that eats the sheet. Writes coverage and param. Each point's arrival is its distance from the
start plus a seeded rag noise; the front stands at speed x the whole 1/60 s ticks since the start, so
it only advances, `?t=` gives the same front, and a resize keeps it. Where the front has passed,
param is the time since it passed over `scorch` (0 at the front, 1 `scorch` seconds later), and the
paper is gone (coverage 0, the page's ground shows) where param reaches 1. So the order from the
paper is: front, scorch band, hole. Paper ahead of the front is untouched. Read the param with
`materials.paper({ scorch: true })`, and light the front with `lights.ember`.

- `from`: `"bottom"` (the bottom edge) or `[x, y]`, a point in page fractions (y down).
- `speed`: short-side units per second, above 0.
- `rag`: 0..1, how ragged the front is. At 1 the front shifts up to 0.08 short-side units (`RAG_AMP`).
- `scorch`: seconds from the front passing to the paper being gone, above 0.
- `startAt`: the paint time in seconds the burn starts at, or `null` to wait.
- `tear`: 0..1, default 0. Adds wide slow layers (up to 0.26 short-side units, `TEAR_WIDE`) and fine ridged layers to the
  arrival, so the front starts in spots, races and stalls, opens holes, leaves islands and has a jagged edge. It still only
  advances, because the arrival map never changes.
- `linger`: short-side units, 0 or above, default 0. How far the front travels after a point's paper is gone while its
  embers still glow (`lights.ember`'s `specks`). The settle time includes it.

`BurnField` is the `Field` plus:

- `start(lead?)`: starts a waiting burn at the paint time of the latest frame. `lead` (short-side
  units, default 0) places the front that far from its start at once; a negative lead places it behind the start. A second `start()` on a
  started burn is ignored. It asks the engine to re-settle (`FieldContext.resettle`), so under
  reduced motion the page rests at once on the end state (the whole card burned).
- `startAt`: the start time, or null while waiting. It is kept on the field, so `setTime` and a
  re-init give the same burn. `Painter.set({ fields })` with a new burn that has a number also starts one.
- `front(t)`: the front's distance from the start at paint time `t`, short-side units (far negative
  before the start). `frontNow()`: the same at the latest frame drawn. `band`: the scorch band's depth, `speed x scorch`. `maxShift`: the front's largest shift
  from the rag and the tear, short-side units. `linger`: as declared. `opts` and `size()`: what `lights.ember` reads for its region.

One burn field per page: its shade chunk's uniform names (`pkBurn*`) are shared. It is not stateful
(the engine does not replay it); it settles, once started, at the tick where the whole sheet has burned and the `linger` has passed.

### Field contract types

For writing a field of your own.

- `Field`: `{ kind: "shape" | "points" | "grown" | "ink", writes, init(gl, ctx), shade?, props?, with? }`. `shade`
  shares GLSL, uniforms and textures with the shade pass so a material or light can evaluate the
  field's own formula at any point. A shade chunk that defines `PK_FIELD_UNBOUNDED` keeps coverage beyond the sheet's
  edges under a perspective camera (see "The camera"). `props` are the options the field was made with, and `with(props)` makes the same
  field with other props (the hook's `setField`), as `Light.props` and `Light.with`. Every kit field records both,
  except `fields.burn`, which has no `with`: the page and its `lights.ember` hold the burn object. A field a page writes
  itself may leave both out; `setField` then throws.
- `Field.shade.live`: a function that gives GPU images the field keeps current itself (a simulation's state), as
  `{ key: { tex, mips? } }`. The shade pass binds each to `uniform sampler2D <key>` on its own unit after the field's
  `textures`, on every draw. The keys stay fixed for the field's life. The field owns and frees the textures.
  `mips: true` sets trilinear filtering and the field builds the mip chain. Keep `live` cheap: the engine may call it
  outside a draw to count units.
- `FieldRuntime`: what `init` returns: `draw`, optional `drawRest`, `resize`, `dispose`, `settled`,
  `stateful`, `settleTicks`, `palette` and `still`. A stateful field is replayed from its seed by `setTime`.
  `still(t)` is true when a draw at `t` would give the layer drawn last. When every field on the page says so, a live
  frame keeps the sheet and only lights it again; a field that leaves it out is drawn on every frame. The engine asks
  every field once before each draw, so a field may read there what its page's functions give at `t`. The kit's own
  fields answer from what their shader reads: `text`, `halftone`, and any `shape` that reads neither `uTime` nor `uDt`.
  They answer for their own draws only: a wrapper with a `draw` of its own (`{ ...rt, draw }`) is drawn on every frame.
  A page's function (`frame`, a `cell` or `grow`) is called once a frame, whether the field draws or not.
  A field of your own that writes `param` draws into `sheet.outDir`: blue is the value and alpha is 1
  (alpha 0 means "not written"). If it also writes direction there, it masks each pass to its own
  components (red and green for direction, blue and alpha for param).
- `FieldContext`: what `init` gets: `seed`, `rand()`, live `detail` and `size`, `float`,
  `invalidate()` (redraw after outside input changed), `resettle()` (the field's settle time changed,
  as when a waiting burn starts: under reduced motion the engine rests on the frame at the new settle
  time; otherwise it redraws, as `invalidate`) and `colours()`.
- `RampColours`: `{ ground, ink, stops }` as CSS colour strings. A field that needs the palette
  reads it here, never from the page's tokens.
- `InkSource`: `"text"` (from `fields.text`) or `"picture"` (from any other field).
- `PerFrame<T>`: a value, or a function of the paint's time in seconds. Per-frame change goes
  through these, never through a new material or light.
- `Uniforms`: `Record<string, number | number[]>`.

## Materials

`materials` is `{ matte, paper, denim, sheen, glass, water, foil, film, picture }`. The index in `PaintOptions.materials`
is the slot a field writes.

Every material but water takes `tone` (`ToneOptions`): its colour as a position on the page's ramp,
0..1. 0 is the ground token (the default), 1 the ink token, and between them the ramp's stops (the
accents sorted by lightness from the ground's end toward the ink's, so stop 1 is the accent nearest the ground), mixed in OKLab: the scale of water's `under` and glow's `hues`. With one
accent, 0.5 is that accent. Two materials in two slots with two tones give two surfaces two colours
from one palette (a card on a desk: `test/pages/tone.html`). The tone follows the tokens: the engine
resolves it again whenever the ramp rebuilds. Matte's and paper's fine colour variation (by detail)
moves toward the stop beside the tone that lies farther from it (`rampAway`; stop 1 at tone 0), so
the dial reaches every tone, a stop included. Denim's tone is its undyed yarn: a tone equal to its
dye leaves no weave colour. Sheen and glass build their dim body from the tone and the ink.

- `materials.matte(options?)` and `MatteOptions`: plain diffuse in its tone (default the ground colour), ink printed from the ink token. Law: relief.
  `colourLed` (a string, default unset): the reason the surface is colour-led (below).
  `plain` (a string, default unset): the reason the surface is plain paint (below); it implies `colourLed` (setting both throws).

  **Colour-led materials** (the owner's decision of 2026-12-04; since 2026-12-22 the claim excuses the page from no law). A
  material whose detail is in its colour, such as a sanded, oiled board or a sheet of writing paper, says so with `colourLed:
  "<reason>"`; the material reports it as `Material.colourLed` and through `__paint.materials()`. A blank or non-string reason
  throws. A page is colour-led when every material slot it has is colour-led (`src/checks/colour-led.ts`). It is held to the
  relief law like any other: a swatch by its slope ("Swatch-scale limits"), which `swatches/wood` (0.0227 at least, over 0.011) and
  the letter papers (0.19) pass. What the claim changes:
  - the detail check reads its shares with the picture ink on (text ink still off), so the fine colour the dial adds counts.
    A swatch is read at the scale of its own dial structure (Phase 5 Task 9, the owner's ruling of 2026-12-04, fixed before any reading):
    `swatch.json` `tile.detailScaleMm` is the SIZE of the finest feature its detail dial adds, sourced in `notes.md`: for a structure that
    fills its cell (grain, weave, strokes, sand) its period; for a sparse feature much smaller than its cell (wood's 0.29 mm pores in 2 mm
    cells) the feature's width, since at 2 mm / 4 px = 0.5 mm per px a 0.29 mm pore is sub-pixel. The
    check reads the page at `detailScaleMm / detail.closeScalePx` (4) mm per pixel, so that size spans 4 px: the canvas, at the page's
    own view size (640 x 640), shows the centre of a picture that large (`__paint.closeUp`). Why 4, not 2: a size across 2 px is Nyquist (0.5 cycles per px) and a field's
    anti-alias fade removes it (a structure finer than about 0.35 to 0.5 cycles per px fades out); at 4 px it is 0.25 cycles per px.
    The rule: mm per px = min(the default view's mm per px, max(detailScaleMm / 4, tile mm / `detail.maxSheetPx` (8192))): never coarser
    than the default view, never past the largest sheet. Wood (0.29 mm vessels, the Hamburg wood atlas's mean tangential vessel
    diameter) reads at the cap, 0.0732 mm per px, the centre of an 8192 px picture.
    A colour-led page reads the material's unlit colour picture at every view it is read at (a colour-led swatch with `tile.metres` and no `tile.detailScaleMm` FAILS detail, "colour-led swatch declares no detail scale"; `test/faults/detail-wood-colour-flat-no-scale`): (kit-fix unit, 2026-12-04, "the detail check counts their
    colour detail"): the hook `__paint.setAlbedoView(true)` draws each pixel as the albedo the export pass writes (ink printed,
    sRGB-encoded, no light, shoulder, grain or dither). Every other swatch reads the lit page (finish grain and screen off, all ink
    off). The limit is the same `detail.minRise` (rising strictly). A swatch with no `tile.detailScaleMm`, and every bar and
    test page, is read at its standard view as before.

  Honest use: the fine structure the dial adds is in the colour (a board's grain and pores), or the lit relief hides what the dial
  adds (writing paper: its lit fibre reads 0.967 at detail 0.5 and 0.966 at 1, so only the unlit colour still rises). A claim whose
  colour is flat fails detail: a dial wired to nothing (`test/faults/detail-wood-dial-dead`), or one that reaches only the heights
  (`test/faults/detail-wood-colour-flat`). One slot that is not colour-led keeps the whole page under the lit reading.

  **Swatch-scale limits** (Phase 5 Task 9, the owner's decision of 2026-12-04, "swatches with a real-world size get their own relief and
  blank-frame limits"): a target is swatch-scale when it is a swatch (its config has `tile.metres`). Such a target reads
  `render.blankStdSwatch` in place of `render.blankStd`, `relight.reliefDiffSwatch` in place of `relight.reliefDiff` and
  `relight.reliefRawFloorSwatch` in place of `relight.reliefRawFloor`, wherever the table has the Swatch key (`threshold()` in
  `src/checks/threshold.ts`). In place of the sheet's height range (`relight.minRelief`) the relief law reads the slope of the
  surface's own normal (`relight.minSwatchSlope`, `src/checks/laws/surface-slope.ts`): light sees slope, and height ranks these
  surfaces wrongly (wool stands 0.0034 high with a slope of 0.6, a board 0.0003 with 0.023). At detail 0 the dial takes a
  surface's fine structure away by design, so one whose relief is only that (a slope over the floor at its own detail, on a sheet
  under `relight.minRelief`) skips the law there; a surface with macro relief must keep it. Each Swatch key is set by the kit's gap rule (the geometric mean of the weakest honest
  swatch reading and the nearest planted-fault reading, rounded as the rule says) from the kept swatches (00-plain, wood, trim_paint,
  plaster; a plain swatch counts only for the floors it still reads) and their faults, both margins at least 1.5 x or
  the work stops. Bars and test pages carry no `tile`, so they read the plain keys exactly as before.

  **Plain paint** (the owner's decision of 2026-12-04, "plain paint is honest"). A material whose true-size structure is below what the
  checks' floors can see at the check's scale says so with `plain: "<reason>"`; it reports `Material.plain` (and `colourLed`, the same
  reason) through `__paint.materials()`. A blank or non-string reason throws, and so does setting both `plain` and `colourLed`. A page is
  plain when every material slot is plain. Plain is the one declared way out of the relief law, for a swatch only. A plain page is
  read by the detail check as a colour-led page is, and:
  - the relief law skips, the reason and the slope on its line;
  - the export check skips the picture-slope floor (`relight.minPictureSlope`), the reason on its line;
  - still guarding it: render's blank-frame floor (`render.blankStdSwatch`: trim paint reads 0.0155 over 0.002), the seam, relit-colour (`export.meanDE`, `worstTenthDE`), baked-light (`keyDrift`) and roughness checks, the
    palette, banding-grain, hygiene and still checks, and the detail check's dial rise;
  - the misuse guard: a plain page whose slope is over `relight.minSwatchSlope`, or whose normal picture's slope reaches
    `relight.minPictureSlope`, FAILS with "claims plain but has structure" (`test/faults/relight-wood-claims-plain`,
    `export-wood-claims-plain`);
  - a plain page that draws nothing still fails: a black canvas (no light) fails palette and banding-grain
    (`test/faults/palette-trim_paint-plain-no-light`), a field that draws nothing fails detail
    (`detail-trim_paint-plain-no-field`), and a page that never calls paint has no hook, so render reads it as partial, which the gate
    never counts as a pass (`render-trim_paint-plain-no-paint`, pinned in faults.test.ts).
  Honest use: the material's true-size structure (ridges, grain, pores) is below what the floors read at the check's scale, and the page
  is one smooth colour whose lit look three.js carries in the scene (trim paint: 20 um ridges 2 mm apart on a 0.5 m tile, at 0.78 mm per
  pixel in a 640 px picture). Not honest: a material with visible relief or colour structure (wood, plaster, cloth), or a claim made to
  pass a floor. Close-up structure (the brush noise at a close view) is not judged; it is a wave 2 item.
- `materials.paper(options?)` and `PaperOptions`: fibre micro relief and soft wrap diffuse. `fibre`
  `colourLed` (a string, default unset): as `materials.matte`'s ("Colour-led materials" above), for a flat sheet of writing paper. The paper's GLSL is the same either way.
  0..1 (default 1): how strongly fibres tilt the light at detail 1. `translucency` 0..1 (default
  0.3): how much light the sheet lets through. `scorch` (default false): read the sheet's param as
  scorch (`fields.burn`): where it is above 0 the paper's OKLab lightness is scaled down toward 0
  (char) by a fixed curve, half gone by param 0.3 and all gone at 1, in either scheme; the hue stays
  the paper's. `transmit` 0..1 (default 0): the share of the light reaching the sheet's back (from
  a light with `behind: true`) the paper passes to the viewer. Per channel it passes `transmit` x
  the paper's colour before ink (its tone, with the pulp and the scorch) x its relief's thickness
  share `exp(-3 x max(height, 0) / 0.0625)` x (1 - ink), spread over a frost of 0.004 short-side
  units (`PAPER_FROST`), so the light takes the paper's tone, raised relief passes less, and printed
  ink blocks it. At 0 or unset the paper compiles none of it. `varnish` 0..1 (default 0): a clear
  coat over the face that mirrors a surround (`lights.sky`, `lights.studio`): f0 `VARNISH_F0`
  (`pkF0(1.5)` = 0.04, builder: a clear resin's index), the option as its mirror share, blur 1 at its
  own satin width `VARNISH_ROUGH` (0.75, builder: halfway between ink's semi-gloss 0.5 and paper's
  matte 1) through MatOut's `blurRough`, so the key's lobe on the paper does not change. All of it
  sits inside `#ifdef PK_SURROUND_BLUR`: under no surround the text, with that define's blocks
  taken out, is the unvarnished paper's. Ink printed on it mixes the share toward ink's own
  (`printInk`); the width stays the varnish's. At 0 or unset the paper compiles none of it. The
  reflect law reads a varnished paper slot as glossy. Test faults: `backlight-through-ink`
  (ink passes light as bare paper does), `backlight-painted` (the share is added to the paper's
  colour and nothing passes from behind), `backlight-untoned` (the share without the paper's colour), and
  `backlight-ground-spill` (shade.ts: the light behind reaches the bare ground). Ink follows the fibres at high detail. Law: relief (a
  light behind declares transmit).
  On a sheet of real size (`PaintOptions.metres`; Phase 5 Task 12, the controller's ruling R2): the live text counts the fibre's
  strands (0.035 and 0.21 cells per pixel along and across) and pulp (0.45 per pixel) and takes its slope over one pixel, all in
  sheet pixels (`side = min(uSheetSize)`), so on a swatch the fibre would change size in mm with every view, close view and export
  size. With `metres` set it draws `glslMetric` instead: the same rates and step per reference pixel, `side` = the short side in mm
  x `PAPER_PX_PER_MM` (96 / 25.4 = 3.7795 reference px per mm). Source of the scale: the art pages' own look at a stated reference.
  They are judged at device ratio 1, where a sheet pixel is a CSS pixel, and CSS fixes the CSS pixel at 1/96 inch (CSS Values and
  Units Level 3, "Absolute lengths"); so the metric fibre is the art pages' fibre, at the size a CSS pixel stands for. A cited
  paper-fibre figure was not used: a real fibre is tens of micrometres wide, under a pixel at a swatch's shipped size, so it would
  alias. A repeating sheet with `metres` draws `glslMetricTiled`: the tiled fibre's whole counts per tile are the same rates x the
  tile's reference pixels, rounded (at least 1): a 0.06 m tile (`swatches/pages`) has 8 cells along a strand, 48 across and 102 of
  pulp (the fixed counts 22, 134 and 288 stand for a 640 px sheet and stay for a tiled page with no `metres`). The metric texts also
  keep the detail dial's contract (AGENTS.md: the dial changes only fine structure, macro structure stays at detail 0; the decision "a
  flat sheet only has to rise from flat"): the live text scales paper's whole colour variation by the dial (`uDetail * 0.04 * f0`), so
  a sheet whose only colour is paper's is flat at detail 0; on a metric sheet the strands' tone (the coarse part, periods 4.8 and 28.6
  reference px) stays at its 0.04 weight at every detail and the dial scales only the pulp's tone (`$_pulp`, period 2.2 reference px).
  The relief (the fibre's tilt of the normal) is unchanged. A paint with no
  `metres` compiles exactly what it did (`paper-back.test.ts` hash pins; `paper-metric.test.ts`). Page test:
  `test/pages/paper-metric.test.ts` (exported at 256 and 512 px, the larger averaged down, the fibre must match: correlation over
  0.8 and the same slope; with no `metres` it does not match).
- `materials.denim(options?)` and `DenimOptions`: indigo cloth on a twill field. `wear` 0..1
  (default 0.4): how far wear lightens the dye on the highest relief. `dye`: `"ink"` (default) or
  `"accent0"` (the ramp's middle stop). Laws: relief, highlight.
- `materials.sheen(options)` and `SheenOptions`: anisotropic gloss for metal and satin; a Ward
  lobe streaked along the direction image. `roughness` 0..1 (0.1 polished, 0.5 satin).
  `anisotropy` 0..1 (0 round). `roughness` is the highlight's width at every `anisotropy`: 0 is the streak with its two
  widths equal. Law: highlight.
  A roughness has two scales in the kit. On `sheen` and `denim` it is the width itself (sigma = roughness / sqrt 2 in
  slope). On `foil`, `film`, paper and a material of your own that leaves `m.aniso` at 0, the highlight is the round
  lobe, whose sigma runs only from 0.088 (roughness 0) to 0.354 (1). So 0.3 on `foil` is as wide as 0.15 on `sheen`.
  Printed ink has one highlight of its own on all of them: round, sigma 0.121.
- `await materials.picture(options)` and `PictureOptions`: a surface shaded from an exported picture set (the colour, normal
  and roughness pictures `exportMaps` writes) by the page's own lights, in the reduced model: diffuse plus the kit's
  specular lobe at F0 0.04 (`PICTURE_SPEC`, three.js's dielectric F0), standing in for three.js's GGX; no wrap, no
  anisotropy, no ink printed (the colour picture already holds the swatch's ink). `color`, `normal` and `rough` are URLs.
  The colour is sRGB-encoded and decoded to linear in the shader; the normal is tangent space, +X right, +Y up,
  `n * 0.5 + 0.5`, laid on the sheet's own normal; roughness is the green channel. The set repeats by `fract` of the
  sheet's uv (the upload clamps). `metres` is carried as a prop for the page, not used. It returns a **Promise**: the
  pictures load before the material exists, because `Material.textures` holds decoded pictures only; `await` it before
  `paint`. It has no `with`. Laws: relief, highlight. On a flat sheet the relief law reads the picture's own slope
  (the rms slope of its normal through `exportMaps`, over `relight.minPictureSlope`), so the page needs
  `exportRepeat: false` unless its fields tile. The live swatch drawn with `setReduced(true)` takes the same F0.
- `materials.glass(options)` and `GlassOptions`: backlit frosted glass. `frost`: short-side units
  over which light from behind spreads (0 clear). `transmit`: share of the light behind that
  passes, default 0.9. `rim`: -1..1, how much more the rim passes than the face, default 0.6.
  `rimWidth`: default 0.008. `gloss`: front sheen, 0..1, default 0.3. `etch`: 0..1, default
  0.15: how unevenly the frost's fine etch passes light, pixel to pixel, at detail 1. It is fine
  structure scaled by the detail dial (none at detail 0). It is the only part of the etch a page lit
  from behind alone shows, and it reads on the dimmer glass: the finish's shoulder flattens it where
  the glass is blown past white. Printed ink on the glass is opaque: it stops the light behind, as ink on paper does.
  Lit by a light with `behind: true`. Law: transmit.
- `materials.water(options)` and `WaterMaterialOptions`: exactly one of `under` and `body`, else a RangeError. `body`, a
  ramp position 0..1, is the deep water's own colour for a sea with no floor (`fields.ocean`): no floor, layer or
  refraction compiles, and `absorb` with it throws. `{ under }`, a canvas drawn at the canvas's
  aspect, refracted by the water's slope. Its red channel is a position on the page's ramp (0
  ground, 1 ink), so it follows the tokens; draw it with a tone, not a colour. Uploaded once per
  material object. Needs `fields.water`. No law of its own.
  The surface mirrors the surround: it sets `MatOut.f0` from the water field's index, ((ior - 1) / (ior + 1))^2 (`pkF0`,
  0.0201 at the default 1.33), and `MatOut.mirror` to 1, so `lights.sky` reflects in the mirror direction by Schlick's
  curve. On a page with no surround nothing reads them. With today's fixed eye a pool seen head-on mirrors faintly
  (2% of the sky); the `mirror` law reads it toward grazing through the tilt.
  Under a perspective camera it reads the water at the pixel's footprint, and the slope spread of the waves not drawn
  widens its round highlight: the Blinn-Phong exponent e becomes e' with 2 / (e' + 2) = 2 / (e + 2) + spread (never
  under 8, rough 1), and its `spec` is scaled by (e' + 2) / (e + 2), so the highlight's light is kept. The same spread
  blurs the sky's reflection and averages its Fresnel (Task 28 part C, driver's ruling 1; spec Behavior 30): the water
  hands its spread to `lights.sky` through the perspective-only global `pkSlopeSpread`, and the sky reads its mirror
  as 16 equal-weight taps of the slope along the view (a unit Gaussian's stratum midpoints, Phi^-1((j + 0.5) / 16),
  scaled to variance 1; the along-view variance is v.x vd.x^2 + v.y vd.y^2, diagonal only: the water keeps no xy
  covariance, so for a wave at 45 degrees to the sheet's axes it reads half the true variance along the wave and half the
  wave's variance across it, where the truth is 0, an error of up to half; the open sea's
  spread is per axis too). Each tap tilts the normal and reads its own
  mirror ray and its own Schlick reflectance, so Fresnel is averaged over the same slopes as the sky; a tap whose ray
  falls below the horizon reads the sky's 0. Why 16 (builder): at a grazing view a facet mirrors a narrow bright peak
  just above the slope where its ray leaves the sky, which 4 Gauss-Hermite taps step over (they left the far mean 2.7
  to 3.7% under the 4x reference, dark); 16 is the least count within 0.1% of 64 on the page's own far mean, chosen by
  convergence, not by the reference. With no spread it is the single ray; under the ortho camera none of it compiles.
  `soft`, 0 (default) to 1: ripples too small to draw, as slope variance (1 adds `WATER_SOFT_VAR`, 0.004, per axis). The
  surround is then read blurred both ways (the roughness blur's closed form), so a lamp's reflection has a bright middle and
  soft edges, not one flat tone. Fresnel is read once, at the mirror direction, not per facet. Lamps on water look right
  near 0.1 (by eye).
  `absorb: { pull, pullTarget } | null` (default null): the water takes red first with depth (Beer-Lambert). The floor's
  colour, and the layer's, is scaled per channel by exp(-k x path), with `k` pure water's absorption per metre at the
  sRGB primaries, `WATER_ABSORB` = (0.2665, 0.0565, 0.01011) (Pope and Fry 1997, `src/engine/glsl/absorb.ts`). The
  path is the refracted view path down to what the eye meets plus the light's path straight down to it, in metres
  through the field's `metres`. The pull moves the absorption's colour, not the light that comes out: `k` is mixed by
  `pull` (0..1) toward coefficients proportional to -ln of the target's linear colour, scaled to `k`'s mean
  (`absorbTarget`). The target is the ground for `pullTarget` `"ground"`, and for `"nearest"` the ramp stop nearest
  pure water's own colour. At no depth exp(0) is 1, so the floor shows its own colour for any pull, and the pull acts
  at every depth. Compiles only on a page that sets it (`PK_ABSORB`). `__paint.materials()` reports `absorb: true` for
  its slot, which the `absorb` law reads.
  `glint: { scale, glitter?: { density, rate, drift? } } | null` (default null; `body` only, a RangeError with `under`): the
  sea's sun glint in place of the kit's round highlight (glsl/ocean.ts `glslSeaGlint`, ported from the experiment's lobe):
  Gaussian slopes about the pixel's mean slope (variance `pkSlopeSpread` + 1.5e-4), Schlick Fresnel at f0 0.02, Smith masking
  per direction (view and sun): Smith's Lambda from the whole sea's slope variance about its mean plane (`pkSeaVTot`: every wave,
  drawn or not, at its drawn amplitude, plus 1.5e-4), so the masks do not change with the
  pixel's size (the planted fault `sea-mask-pixel` takes the pixel's slope and spread instead); no cap. `scale` is finite and above 0 (the owner's value by eye, never a default).
  `glitter` gates the glint by cells of the footprint's size that ride the waves (placed by the rest point `pkSeaP`), each
  lit for `1 / rate` seconds at random, `density` in (0, 1] the share of cells lit at a footprint of 0.006 m^2 (about 7.7 cm a side; a coarser one reaches full
  coverage, a finer one stops at 0.035 density) and `rate` in
  (0, 15] cycles a second (15 Hz is half of 30 fps); the mean is kept. `drift` in [0, 1] m/s (default 0) moves the cells
  downwind (the field's wind heading) at that speed, so each sparkle travels with the ripples instead of blinking in place
  while the waves slide under it: cells fixed on the plane read as shaking. The phase speed of the shortest drawn ripple
  (3 cm, capillary-gravity: c = sqrt(g / k + sigma k / rho), sigma 0.0728 N/m, rho 1025 kg/m^3) is about 0.25 m/s. The page's seed moves the cells (`(seed - 1) 37`
  is added to each cell's key: exactly 0 at seed 1, so seed 1 keeps the experiment's cells, and any other seed lights others). It sets `spec` to 1, declares the `highlight` law
  (which under a perspective camera the sky law's part (c) judges) and reads only under a perspective camera (under the
  ortho camera the material keeps the kit's lobe). `paint()` throws a RangeError when the paint has no `fields.ocean`.
  The shade pass then defines `PK_SEA_GLINT`, adds `glint`, `glitD` and `glitRate` to `MatOut` and stitches in `pkSeaGlint`
  after the ocean's chunk; a page without `glint` holds none of it. `__paint.materials()` reports `glint: true`. The planted
  fault `sea-glint-fixed` (paint.ts) makes the sea's lobe alone read a baked light direction, so a page without `glint` is untouched.
- `materials.foil(options)` and `FoilOptions`: holographic foil, a reflection grating. Its grooves
  run along the sheet's direction image, so a field paints the pattern (sunburst, cracked ice,
  stripes) as a direction per point; a direction of length 0 means no grooves (the round highlight
  alone), and a graded one gives the grating that share of the highlight. Its colour is computed per
  light from the grating equation across the grooves (order m shows d |X.(l + v)| / m nm), each
  visible order a band through `pk_spectrum`, pulled toward the ramp, so it moves when a light or the
  tilt moves and never with the clock. `spacing`: groove spacing in um, 1.0 to 2.0 (the range holo
  film is sold at). `orders`: 1 to 7, default 2. `pull` 0..1 and `pullTarget` `"nearest"` or
  `"ground"`: as `pullToRamp`; the pull moves each band's colour and keeps its luminance.
  `roughness` 0..1, default 0.3: the highlight's width along the grooves. Under one directional key
  and no tilt, every point with the same groove shows one colour; a lamp gives each point its own
  light direction, so the colour sweeps in bands. Its body is a dim metal, as sheen's, in its `tone`.
  Printed ink covers the foil by the ink amount (ink is not iridescent); an opaque white under-print
  is another slot. Laws: iridescence, highlight. The highlight law reads only foil with no grooves (direction length 0):
  a grooved point's shine is placed by the grating equation, not the mirror direction, and the iridescence law reads it.
- `materials.film(options)` and `FilmOptions`: a thin transparent film on a base, such as the oxide on
  tempered steel. Light reflects off the film's top and off the base under it, and the two reflections
  interfere. The thickness runs along the sheet's `param` channel (a field writes it with `fieldParam`).
  `range`: `[a, b]`, the thickness in nm at param 0 and at param 1; a reversed range is allowed. `ior`:
  the film's index, 1 or more. `base`: `"metal"` (iron, Johnson and Christy 1974) or `"dielectric"` (a
  clear base of index 1.5, glTF's default). `pull` 0..1 and `pullTarget` `"nearest"` or `"ground"`: as
  foil's. `roughness` 0..1, default 0.3: the highlight's width. Its colour is two-beam interference over
  380 to 780 nm through `pk_spectrum`, and it reads the angle between the eye and the half vector. So
  the hue shifts a little when the key's angle off the eye changes, holds when a key swings around the eye or the
  surface tilts (the highlight still moves), and never moves with the clock. Under one directional key,
  one thickness shows one hue wherever it is. A high `ior` nearly hides the shift. Its body is a dim metal,
  as foil's, in its `tone`. Printed ink covers the film by the ink amount. Laws: iridescence, highlight.
- `Material`: the contract: `{ id, glsl, uniforms, laws, frame?, resolve?, textures?, derive?, grating?, film?, local?, props?, with? }`. `local: true` says the shader reads the sheet at its own pixel and at most a few texels beside it, so the hook's `closeUp` may draw a part. `derive` acts under a perspective camera only (see "Detail sized to the screen"). A derive pass sees only `uSheet`, `uDirTex`, `uHasDir`, `uHasParam`, `uSheetSize`, `uSlot` and `uSlots`: it does not see the material's own `u_$_*` uniforms, and it is not re-run when they change. A material a
  page writes itself is custom (`__paint.parts()` reports it with `from` null): its `laws` must name at least one law,
  and a custom material whose slot the key's (else the lamp's) specular term lights is held to `highlight` as well; the
  relight check tests both (the gate fails a custom material with no laws). `frame(t)`
  gives per-draw uniforms; `resolve(ramp)` gives uniforms from the palette, laid over `uniforms`, and
  the engine calls it again whenever the ramp rebuilds (as `Light.resolve`); `textures` are pictures
  bound to `u_$_<key>`. Its GLSL starts from `matBase(s, tone)` (a linear colour) or `matBase(s)`
  (the ground). `grating: true` (foil's): the shade pass compiles the grating lobe and the
  spectrum, and every light's highlight (`specColour`) takes the grating's colours where the
  material sets MatOut's `diffract`. `film: { range, ior, base }` (film's): the same for the film lobe,
  where the material sets MatOut's `filmShare`; `__paint.materials()` reports it per slot, and `grating: true` for a grating.
  MatOut's `f0` (the head-on reflectance, 0..1) and `mirror` (0..1, the share of it that mirrors the surround by
  Schlick's curve) are 0 in `matBase`, so a material reflects nothing until it sets them. MatOut's `blur` (0..1, 0 in
  `matBase`) is the share of that reflection read blurred over the highlight's own lobe (the roughness blur, below)
  rather than along the single mirror ray. `blur` exists only under `PK_SURROUND_BLUR`, which the shade pass defines only on a page with a surround, so a page's own material writes `m.blur` (or its own name for the MatOut) inside `#ifdef PK_SURROUND_BLUR`, as the kit materials do, or it fails to compile on a page with none. Who sets them: `materials.water` (f0 from its index, mirror 1, blur 0: its
  `rough` is its glint's width, so it reflects sharp); `sheen` and `foil` (f0 the Rec. 709 luminance of their dim metal
  body, the plan's "metals take their dim body's reflectance", one channel, so the reflection is not tinted by the body;
  mirror 1, `SHEEN_MIRROR`, `FOIL_MIRROR`, builder; blur 1; on foil's grooves the mirror takes
  `(1 - diffract) + diffract x FOIL_ZERO_ORDER`, the plain share and the zeroth order); `film` (f0 the body's luminance on a metal base, `pkF0(ior)`
  of the film's top face on a dielectric one, the interference not carried into the reflection; mirror 1,
  `FILM_MIRROR`; blur 1); and ink, through `printInk`, which takes f0 toward `INK_F0` (`pkF0(1.5)` = 0.04, builder: a
  clear binder's index), mirror toward `INK_MIRROR` (0.25, builder: semi-gloss) and blur toward 1 by the ink amount
  (exported from `src/engine/shade.ts`); and `paper` with a `varnish` (f0 `VARNISH_F0`, mirror the varnish, blur 1).
  MatOut's `blurRough` (also only under `PK_SURROUND_BLUR`; -1 in `matBase`) is the blur's own width where it is 0 or
  above, read by the round lobe in place of `rough`; only paper's varnish sets it (`VARNISH_ROUGH`), so the key's
  highlight keeps `rough`. On a page with no surround none of it is read.
  The shade pass defines `float pkSchlick(float f0, float c)` (Schlick's reflectance at cosine c) and
  `float pkF0(float ior)` (((ior - 1) / (ior + 1))^2, 0.0201 for water at 1.33) for any material or light
  (`src/engine/glsl/fresnel.ts`; `schlick` and `f0OfIor` are the TypeScript twins). `props` are the options the
  material was made with, and `with(props)` makes the same material with other props (the hook's `setMaterial`), as
  `Light.props` and `Light.with`. Every kit material records both. A material a page writes itself may leave both
  out; `setMaterial` then throws.
- `ToneOptions`: `{ tone? }`, the ramp position above.
- `Law`: `"relief" | "falloff" | "highlight" | "tint" | "caustic" | "transmit" | "shadow" | "iridescence" | "burn" | "fill" | "bounce" | "gobo" | "absorb" | "mirror" | "headroom" | "sky" | "haze" | "halo" | "footprint" | "reflect" | "ocean" | "conserve"`.
  gobo (the `relight` check, declared by a key with a `gobo`; `src/checks/laws/gobo.ts`): read with the grain at 0 and
  the sky at `mirror: 0`, on fully covered pixels with no ink. The gobo alone is the frame with it over the frame with
  `setLight(i, { gobo: null })`, per pixel in linear luminance, at the key's two test positions. The pattern's dark
  part is where the key's own light with the gobo is under half of it without (the key on against level 0, at the
  first position); under 400 pixels in its dark or its lit part the law is partial. (a) The slide between the two
  positions, the peak of the two maps' cross-correlation (normalized over their overlap, to a fraction of a pixel), is
  within `relight.goboShift` short-side units of `goboShift(height, dirA, dirB)` for the key's directions as drawn.
  (b) The sky's fill on the dark part (the frame minus the frame with the sky at `fill: 0`) keeps over
  `relight.goboFill` of the same fill with `gobo: null` and the key at level 0, in linear light, on the dark part's
  pixels under the finish's shoulder. (c) With the key at level 0 the gobo alone spreads under `relight.goboGone` of
  its spread with the key on. Partial with no light with a gobo on, a tilted page, or an oracle slide over half the
  frame on an axis; (a) is partial when the oracle's slide is not over `relight.goboShift`, (b) with no sky. Proven on
  test/pages/gobo (a window gobo on flat paper with the sky's fill). The relief, highlight and shadow laws read the
  light they move with `setLight(i, { gobo: null })`, so they measure the surface and not the pattern's slide; each
  law's put-back (`setLight(i, null)`) returns the gobo.
  absorb (the `relight` check, on a page with `materials.water` that has `absorb` over a floor whose depth changes; no
  light or material declares it, so a page lists it in `bar.json`; `src/checks/laws/absorb.ts`): read with the grain at
  0, at the `__paint.sheet()` grid points on fully covered texels with no ink whose channels are above 0 and under the
  finish's shoulder (0.8 linear) with absorb on and off. Each point's loss is the frame over the same frame with the
  material's absorb off (`setMaterial(i, { absorb: null })`), per linear channel, so the floor's tone and the lights
  cancel; its depth is the one `__paint.fields()` reports there. Per channel, the least-squares line of ln(loss) on
  depth. (a) Every channel falls (a slope at or over 0 fails, naming the channel), along its line: the residual rms over ln's spread (1 when ln does not vary), worst
  channel, is under `relight.absorbFit`; and red falls fastest: the steeper of green's and blue's slopes over red's is
  under `relight.absorbOrder` (a red that does not fall fails). (b) At no depth the floor shows its own colour: the
  floor tone (the frame with absorb off, mean over the points) times exp of each line's intercept is within
  `relight.absorbShallow` of the floor tone in OKLab. Partial with no absorbing material, no water field (or no depths,
  without WebGL2), under 400 points read, or depths spreading under 0.02 short sides (a flat floor, as bar 05 at the
  gate's time). Proven on test/pages/pool-depth (a floor of one tone sloping 0.1 to 1.0 deep) and test/pages/pool-step
  (one tone at two depths); faults `absorb-flat-tint` fail (a) on the fit and (b), `absorb-grey` fails (a) on the order.
  It reads with the sky at `mirror: 0` when a surround is on: the ratio assumes every light term scales with the floor's
  colour, and the sky's reflection does not.
  mirror (the `relight` check, on a page with a surround (`lights.sky` or `lights.studio`), `materials.water` and a `tilt` option; no light or material
  declares it, so a page lists it in `bar.json`; `src/checks/laws/mirror.ts`): read with the grain at 0. The law turns
  the surface by `setTilt([0, b])` for b = 0, 20, 40, 60, 80 degrees (a page sets `tilt: { max, drive: "none" }`, which
  draws as no tilt until a `setTilt` call). At each tilt, the reflection alone is the frame with the sky at `fill: 0`
  minus the frame with it at `fill: 0, mirror: 0`, in linear light, over the water slot's fully covered pixels with no
  ink, under the finish's shoulder at every tilt. The surround's radiance in the mirror direction, L(r), comes from the
  page's tokens and `__paint.up()` (`surroundOf` in `src/engine/lights/surround-twin.ts`, the TS twin of `pkSurroundAt`), read per pixel from the pixel's sheet
  point (a studio's panels sit at a distance, so L(r) varies over the sheet; the sky's is one value per tilt), and f0
  from the first water field's ior, or the first ocean field's `ior` when the page has no water field. The share is Y(mean (A - B)) / Y(mean L(r)) over the set. (a) The share (the reflection's luminance over that radiance's)
  follows Schlick's curve: the worst |ln(share / schlick(f0, cos b))| over the tilts is under `relight.mirrorFit` (no
  reflection reads infinitely far). (b) With the sky's mirror at 0 the reflection is gone: at each tilt that frame matches
  the frame with the sky at level 0, the per-pixel |difference| of linear luminance summed over the set, over the
  no-sky frame's, under `relight.mirrorGone` at the worst tilt; (b) is partial when the no-sky frame lights under 400 of
  the pixels (nothing but the sky lights the water, so a leftover reflection would not show). (c) Swapping two of the surround's tokens (the sky's zenith and horizon; a studio's walls and its first `hue`
  panel, partial when it has none) moves the reflection at 80 degrees (a perspective page: its most grazing band)
  by more than `relight.mirrorMove` of the expected reflection's change: a share of the sky's own move, so a pool
  and a sea are held to one standard. The expected reflection E is what (a) builds, the mean of Schlick's share times the
  surround's radiance in the mirror direction (F L; on a sea, over the sea's facets), from the tokens before and after
  the swap; with R the mean reflection (linear RGB) and kappa = Y(R) / Y(E) before the swap ((a)'s factor), the reading
  is ((R' - R) / kappa) . (E' - E) / |E' - E|^2: about 1 honest, 0 for a stale palette, 1 - w for a sky mixed with
  weight w on a fixed palette whatever the swap does to the brightness, and 1 for a reflection too bright or dim by a
  constant factor (the share's size stays (a)'s). It is a floor only (no ceiling: over-following is (a)'s to catch). (c)
  is partial when |E' - E| is under 10 times the finish dither's noise on R' - R (half a code per pixel, carried to
  linear light by each pixel's code width, over the set's size, four frames). It reads at 80 degrees only, so a studio
  fault that leaves only the hue panel stale (`studio-panel-baked`) is out of its reach there; the studio test catches it. The no-surround frame of (b) is the surround at level 0 (a studio's `level` scales the whole room). Partial with no sky, no tilt option (a
  perspective page's reading is not built yet), no water material, no water or ocean field, an unset token, under 400 pixels read, or a
  tilt whose mirror direction is at or below the sky's horizon about `up` (the sky gives nothing there: a page leans
  `up` so every mirror direction stays in the sky); (c) alone is partial when the swap cannot reach the sky (the
  `fill` law's rules). Proven on test/pages/pool-mirror (a still pool under the sky, `up` 80 degrees from the sheet's
  normal toward +y), at the field's ior 1.33 and in its `ior15` view (ior 1.5), and on test/pages/studio (the same pool
  under a studio); faults `fresnel-constant` (the share
  fixed at 0.5), `fresnel-f0-fixed` (f0 from a fixed index 1.5) and `fresnel-exponent` (Schlick with exponent 3) fail
  (a), `fresnel-albedo` (the sky painted into the water's colour by angle) fails (b), and `fill-stale-palette` on that
  page (test/faults/mirror-stale-palette) and the near miss `surround-part-stale` (every surround resolved two thirds
  against the first palette, so the reflection follows a swap a third of the way; test/faults/mirror-part-stale) fail (c).
  On a sea (a perspective page with an ocean field, such as bar 15 and test/pages/ocean-analytic.html; Phase 4 Task 2d) the
  waves turn each pixel's normal, so the expected share is Schlick's curve averaged over the sea's own normals, not the flat
  curve. For a sample of each band's pixels (every second row, every fourth column: about 1 pixel in 8) the law calls
  `__paint.waterProbeRows` at the page's time, one row per frame row with that row's footprint matrix (one batched call), and takes the resolved
  slope and the slope variance the footprint left out (`spread`). From them it rebuilds the facets the engine's reflection
  averages (`pkSurroundSpread`: the resolved normal tilted along the view by 32 strata of a Gaussian of the spread's variance
  along the view, twice the engine's 16 taps, so the twin is the finer reference), each with its own mirror ray and Schlick
  reflectance. The band's sky L is the surround's mean radiance in those rays and the expected share is
  Y(mean F L) / Y(mean L); with no waves every facet is the flat one and this is the flat curve (a page with no ocean field
  reads as before). The same limit `relight.mirrorFit` judges it. The law also holds the page's air at density 0 for the
  whole reading (`__paint.setAir`, put back after), because the haze's sky light is in the frame with the sky's mirror at 0
  and not in the frame with no sky, so (b) would read the haze; on a page with no air nothing changes. On a sea the
  reflection's colour moves less than the facets' unweighted mean sky (bar 15: about a third of it), because it leans to
  the grazing facets, whose rays meet the near-horizon sky; (c)'s expected reflection weights each facet by its own
  Schlick share, so an honest sea reads about 1 as a pool does. The planted fault `sea-fresnel-flat` (Schlick from the
  plane's normal, not each wave's facet; test/faults/sea-fresnel-flat, and `?fault=sea-fresnel-flat` on the analytic page)
  fails (a) on both; `surround-part-stale` (test/faults/sea-part-stale, a copy of bar 15, and `?fault=surround-part-stale`
  on the analytic page) fails (c) on both.
  headroom (the `relight` check; `src/checks/laws/headroom.ts`; the paint-kit half of the research's `hdr-bloom`, so
  it tests that light above white stays above 1.0, not bloom; `lights.sun` declares it, and until then a page lists it
  in `bar.json` and the law reads the page's key, else its lamp): read with the grain at 0 through the linear read
  (`linear`, below) over the whole frame and the display frame, with the light at level 0, at its declared level L and
  at 2L. (a) Doubling the light doubles the light it adds, with no ceiling: per lit pixel r is the light's own linear
  luminance at 2L over that at L, and the largest |r - 2|, raw (the RGBA16F target's rounding left in), is under
  `relight.headroomRatio`. A pixel is lit when the light's share (its own linear luminance at L, on minus level 0) is
  above k binary16 steps of the pixel's own total (each channel's step at its largest value over the three frames,
  Rec. 709-weighted), with k = 3 / `relight.headroomRatio`: the three reads' rounding moves r by at most
  2 steps over the share, so on a lit pixel rounding alone stays 1.5x inside the threshold. (b) Light above white reads
  above it: for a light whose declared level is above 1, the brightest 8 x 8 px patch of the linear frame at L reads
  above `relight.headroomAboveWhite` (1 + 2^-10, one half-float step past 1.0); at level 1 or under, (b) is not judged
  and the line says "(b) not judged". (b) reads the frame, so it depends on the surface: a key or lamp page that lists
  headroom needs a surface that returns more than 1/L at its brightest patch. (c) The display is the linear output's
  finish: in each of the three frames the linear frame laid over the ground token (premultiplied over) and put
  through the finish on the CPU with grain 0 (shoulder, then sRGB encode) equals the display frame within
  `relight.headroomFinish` (one 8-bit level plus the dither, 1.5 levels), less the rounding's effect; on a page whose
  halftone screen draws, on fully covered pixels only. Partial when the linear read throws the float-targets error (no
  float render targets: `?nofloat=1`, the 2D fallback; the line names it), when no such light is on, or when fewer
  than 400 pixels are lit; any other error from the linear read fails the law with its message. Proven on test/pages/headroom (a pale matte under a key at level 4) and test/pages/headroom-lamp (a
  lamp at level 3 at its aim); faults `linear-clamped` (the linear output cut at 1.0) fails (a) and (b),
  `linear-shouldered` (the display's shoulder left in) fails (a), `linear-encoded` (the sRGB encode left in) fails (c),
  each on both pages (`test/faults/<fault>` and `<fault>-lamp`). The three faults switch only the linear output's last
  step (`pkLinearOut`); the display source holds none of them.
  sky (the `relight` check; `src/checks/laws/sky.ts`; spec Behaviors 25 and 38, the sky emits light and no light
  lights it; no light declares it: a bar with a perspective camera and the horizon in frame lists it in `bar.json`):
  needs a perspective camera, so under the ortho camera (where every ray meets the plane) or a host camera it reads
  partial and names the camera. Read in the linear output (`linear`, below) over the whole frame, as each pixel's
  Rec. 709 luminance, on three patches found from the camera's rays: the dome (rays that miss the plane, 2 px in from
  the horizon), the matte (fully covered sheet with no ink on a slot that mirrors nothing) and the pool (the same on
  the `materials.water` slot). (a) Doubling the sky's level doubles the dome, the matte's fill alone (the sky at
  `mirror: 0` less the sky at `fill: 0, mirror: 0`) and the pool's reflection alone (the sky at `fill: 0` less the sky
  at `fill: 0, mirror: 0`): per patch, sum |X(2L) - 2 X(L)| over sum 2 X(L) is under `relight.skyScale` (by
  the gap rule; the RGBA16F target's rounding is left in). (a) and (b) read the dome outside every sun's disc and glow (a
  cone of `SUN_GLOW.radius`, 10 degrees, round the sun's direction, `outsideSuns`): the sun's light in the dome is its
  own, not the sky's, so it does not double with the sky and does not follow the other lights (without the cutout,
  test/pages/sun reads (a) 0.435 and (b) 0.87, both failing). The cutout removes only the cap: the fault `sun-in-sky`
  (the sun's light in the visible sky outside the cap) fails (a) on the dome, 0.119 light and 0.116 dark. (b) The page's other lights leave the dome as
  it was: with every other light that is on and puts no light into the dome (not the sky, not `lights.sun`, not a lamp with `scatter`, `inAir`) at twice its level, then at level 0, the dome's sum |Y' - Y| over sum Y is under
  `relight.skyOthers` (the plan's one part in a thousand). While a lamp's halo is on (`inAir`), (a) reads the
  dome as partial, "a lamp's halo lights the dome": the halo is light in the dome that does not double with the sky,
  and no page yet tests the sky with a halo. Partial when no sky is on, its level is not above 0,
  the linear read throws the float-targets error, a patch holds under 400 px or the sky adds no light to it (that
  patch alone), or the dome holds under 400 px outside the suns' discs and glows for (b); any other error from the linear read fails the law.
  Not applicable, which leaves the verdict as it was: a patch on a page with no slot of that kind (the matte of an all-water
  page), (b) with no light but the sky and the sun, and (c)'s strip highlight with no material declaring the highlight law
  (the disc's place is still read). The highlight law under a perspective camera takes the sky law's (c) from the same run
  (a disc's place that fails fails it, though the strip's highlight passes); with no strip read it is partial, and with no sky
  law or no sun in the run it stays partial. A narrowed run (`--laws`) must include `sky` for the highlight law to be judged
  under a perspective camera: `--laws highlight` alone reads partial, `--laws sky,highlight` judges it. Proven on
  test/pages/sky (matte ground and a still pool under a key, an ambient light and the sky, a low perspective camera);
  the fault `sky-albedo` (the sky drawn as a surface colour lit by the ambient light alone, the blind page's
  construction) fails (b). (c), on a page with a light that emits into the dome (`lights.sun`; not judged with none), at
  the sun's two test positions: the centroid of the dome pixels brighter than half the dome's brightest in the linear read
  is within `relight.sunPlace` (by the gap rule) of `sunDiscPixel` of the light's direction there; and on the
  pixels whose ray meets a fully covered, uninked texel of a material that declares `highlight`, with the sun alone on,
  its specular highlight moves as `highlightVerdict` expects, toward the glint `sunDiscPixel` places for the mirrored
  direction (z negated). Proven on test/pages/sun; the fault `sun-fixed` (the disc at a baked direction) fails (c).
  haze (the `relight` check; `src/checks/laws/haze.ts`; spec Behavior 28, far surfaces fade toward the sky's colour at
  the horizon by distance, and the haze follows the sky's token; no light declares it: a bar with `air`, a sky and a
  perspective camera lists it in `bar.json`): needs a perspective camera, so under the ortho camera (every pixel the
  same distance away, no haze drawn) or a host camera it reads partial and names the camera. Read in the linear output
  (`linear`, below) as linear RGB, on the pixels whose ray meets the sheet on a fully covered, uninked texel two texels
  inside its slot, grouped by slot (each slot of a flat matte is one colour before the haze); each pixel's distance is
  its ray's length to the plane (`hitPlane`), and H, the haze's light, is the sky a hair above the horizon from the
  page's tokens (one colour for `lights.sky`; under `lights.artistSky` one per pixel, the sky's radiance along that pixel's
  lifted horizon direction as `glsl/air.ts` reads it, `hazeLightFn`, and (b)'s swap exchanges its zenith's and haze's named tokens). The law reads any surface: it draws the page twice at one time with the same lights,
  with the page's air (C_on) and with the air at density 0 through `__paint.setAir` (C_off), and for an honest haze
  C_on - H = (C_off - H) keep(d) at every pixel, whatever C_off is (waves, many colours). Per pixel
  keepHat = (C_on - H) . (C_off - H) / |C_off - H|^2; a pixel counts where |C_off - H| is at least `HAZE_MIN_CONTRAST`
  (0.02, builder: ten times the half-float read error of 2^-9 relative) of |C_off| + |H| and at least `HALF_MIN_NORMAL` (2^-14, half float's smallest normal value, a format constant: under it the frame's steps are absolute, and with the sky at level 0, H = 0, the relative rule alone drops nothing) and keepHat is above 0, and
  a slot with under 400 counted pixels reads its part partial. A fit is the least-squares line of ln keepHat on the
  pixel's distance from the eye, per slot; its misfit is sqrt(1 - r^2), and it holds under `relight.hazeFit` (by the gap rule). (a) ln keepHat on distance holds. On a page with an unbounded field (`__paint.unbounded()`: `fields.ocean`, `fields.water({ horizon: true })`) the
  law also reads every pixel past the sheet whose ray meets the plane, in the slot of the nearest edge texel (the
  sheet's reads clamp to its edge, as the shader's do), so a sea that runs to the horizon is read to the horizon; a page with no such field reads
  the sheet only. (b) With the sky at `fill: 0, mirror: 0` less the sky at level 0 (the light the haze takes from
  the sky), the tokens at the sky's zenith and horizon swapped move the farthest tenth's light by a share of the sky's
  own change; that share is divided by the haze share the page's own air predicts there (the mean of 1 - keep at each
  pixel's distance, from `__paint.air()`), so an honest haze reads about 1 and a grey not from the sky reads 0 whatever
  the air's density, and it must be over `relight.hazeMove` (by the gap rule). It is not judged when the air
  predicts a mean share under 0.02 (`HAZE_MIN_SHARE`: the half-float read's error would be over a tenth of it) or the
  page has no air. With the sky at level 0 (H is 0, so keepHat = C_on . C_off / |C_off|^2), ln keepHat on distance holds and falls (the far
  ground only darkens), and no keepHat is over 1 + 2^-9 (the air adds no light). (c) With the camera tipped up 20 degrees (`HAZE_PITCH`; down 20 degrees where
  the tip up has no slot of 400 px, named in the line), the same fit on
  distance still holds and a fit on the screen row does not. Where the page's own air changes ln keep by less than
  `hazeTestSpan` (1.5 x sqrt(12) x 2^-9 / `relight.hazeFit`, 0.31) over the tipped view's read distances, a fit would read the
  half-float error, so (c) reads that view at a test density (keep 0.5 at the view's farthest read distance, from the
  camera's maths before any frame) through `setAir`, puts the page's air back, and names the density in the line. Partial when no sky is on, the zenith or horizon is not
  on a token's stop or both sit on one ((b)'s swap alone), no slot holds 400 px, or the linear read throws the
  float-targets error. Past the sheet it reads only where a field is unbounded (above); bare ground past the sheet's edges is not read. Proven on test/pages/haze (four matte tone stripes running away from the eye under the STEEP
  camera, in air); the fault `fog-constant-grey` (a fixed grey in place of the sky's light) fails (b) (and (a) and (c):
  its fade is not an exponential toward H), and `haze-screen-gradient` (the haze reads distance through the camera it was
  painted with, not the camera in force) fails (c) alone: under the paint-time camera it is the honest haze, so (a) and
  (b) read as the page does, and after `setCamera` tips the view its haze stays where it was on the screen, so the fit
  on distance breaks (misfit 0.2081); `haze-screen-row` (the share kept from the pixel's screen row) fails (c)'s row half,
  its fit against the row holding (misfit 0.0009), and fails (a) too.
  footprint (the `relight` check; `src/checks/laws/footprint.ts`; spec Behaviors 30, far detail under a pixel's
  footprint is not drawn and far water stays rough and bright, and 31, a half-pixel camera move does not make the far
  part shimmer; no light declares it: a page with a perspective camera and far detail lists it in `bar.json`): needs a
  perspective camera, so under the ortho camera it reads partial and names the camera. It reads the far third: the
  frame pixels whose ray meets the plane on a fully covered surface (past the sheet only where the page runs to the
  horizon), each 2 px (`FOOT_ERODE`) inside one slot, in the third of those rows nearest the horizon. Its truth is a
  reference: the same page opened at 4 times the frame (`REF_SCALE`, 3840 x 2400 at dpr 1, 8 to 15 s under SwiftShader)
  and box-averaged 4 x 4 down. (a) The camera turns so the image moves half a pixel right, then half a pixel down;
  each turn's mean absolute 8-bit change over the far third, minus the reference's change under the same turn (driver's
  ruling 2: the honest motion, such as the sky's gradient a move down carries through the mirror, moves the reference
  too, so only the alias is left), the larger of the two, must be under `relight.footprintShimmer` (levels, by the
  gap rule's zero-reading case: every honest reading is at or under 0). (b) The far third's mean linear luminance, taken
  over 16 instants (`footprintInstants`: t + 30 frac(k 0.6180339887) s for k = 0 to 15, so k = 0 is the law's own
  time; the page and its reference are stepped with `setTime`, not reopened), summed over the instants, must sit within
  `relight.footprintMean` (by the gap rule) of the reference's sum (the ratio of sums; one instant of a moving sea scatters by 0.021 to
  0.032). (a) and the sun path's width stay at the law's own time. Where `bar.json` declares a sun path
  (`footprint: { sunPath: true }`, driver's ruling 3), the path's width at half height against the reference's is printed
  and never judged (the owner's decision): it cannot separate `footprint-dropped`, which reads 0.005005 at its nearest
  against the honest water page's 0.04769 (inverted), and (b)'s mean catches that fault with a margin of 3.60 under it (3.36 over the weakest honest reading). Partial
  under MIN_SET_PX far-third pixels or on the float-targets error. Proven on test/pages/footprint (formula water to the
  horizon under a low sun and the sky) and test/pages/footprint-cloth (paper and denim on a twill, no sun path): the
  fault `footprint-none` fails (a) on the water, `footprint-unfiltered` fails (a) on the cloth, and `footprint-dropped`
  fails (b)'s mean on the water. A named limit: on the open sea (b) stands close to its limit of 0.012 in any wind, because the far water is
  drawn about 1% darker than its reference and 16 instants still scatter by about 0.005. On copies of bar 15 (light, detail 0.5) seeds 1 to 3
  read 0.005 to 0.013 at 1, 3, 5, 10 and 14 m/s, and over other instants up to 0.021 at 10 m/s and 0.033 at 3. So an honest sea can miss (b) at some
  seeds, as bar 15 does at seed 3 (its notes.md).
  The key-reading laws (relief, highlight, iridescence and its film branch) move a `KEY_KINDS` light that is on,
  `lights.key` or `lights.sun` (`src/checks/laws/ctx.ts`). Relief moves the first. Highlight, iridescence, falloff, tint and
  caustic read every light of their kind in turn (`eachLight`): the others at level 0, and the one read at the level of the
  brightest, so a dim one is judged too. A key with `specular: 0` declares no highlight and is left out. The worst decides.
  transmit, paper branch (the `relight` check, declared by a key or lamp with `behind: true`;
  `src/checks/laws/transmit-paper.ts`): read on the slots `__paint.materials()` reports `transmit: true` for that do not
  declare transmit themselves (`materials.paper` with `transmit`; glass declares it and keeps the glass branch; a page
  with both reads both). Read with the grain at 0, every light at its declared level times one factor, halved until no
  paper pixel reaches the finish's knee with the light behind on. Bare paper is fully covered paper with no ink, printed
  paper has ink of at least 0.5, the ground is coverage 0. (a) The light behind gives over `relight.paperTransmitGain`
  of bare paper's light (linear luminance, with it on against every light behind at level 0), and in the paper's tone:
  the gain's OKLab (a / L, b / L) is within `relight.paperTransmitTone` of the paper's albedo times the colour of the
  lights behind. The albedo is read on the page (the opaque paper under the first ambient, key or lamp in front alone,
  specular 0, divided by that light's colour); a light's colour is `paletteLight(kelvin, tint, ramp)` on the page's
  tokens. With no such light in front, or tokens unset, the tone is not read and (a) is partial. (b) On the printed
  pixels, the mean gain is under `relight.paperInkBlock` of the same pixels' gain with `__paint.setInk(false)`. (c) With every light behind at level 0, the paper differs from the same paper
  made opaque (`setMaterial(slot, { transmit: 0 })`) by under `relight.paperTransmitResidual` of its light; the gain
  over opaque paper's change when the first front key or lamp moves between its test positions is printed, not judged.
  (d) At the declared levels, with the light behind on against off, the 0.99 quantile of the ground pixels' largest
  channel change (8-bit, 0..1) is at most `relight.paperGroundBand`; the mean is printed beside it. Partial with under 400 printed pixels, or with the paper at the knee after the last
  halving; under 400 bare pixels it is not read. Proven on test/pages/paper-back (a key behind) and
  test/pages/paper-back-lamp (a lamp behind); faults `backlight-through-ink` fail (b), `backlight-painted` fail (a) and (c),
  `backlight-untoned` fails (a) by its tone, `backlight-ground-spill` fails (d) (on paper-back only).
  halo (the `relight` check; `src/checks/laws/halo.ts`; spec Behavior 29, a lamp's halo is centred on the lamp, moves
  with it, shows over bare ground, and does not band; declared by `lights.lamp` with `scatter`): the one law that reads
  the light in the air (every other law reads with the halo off). On the first light in the air that is on, in the
  linear output, the halo alone is the frame as declared minus the frame with that light's `scatter: null`, as linear
  luminance. (a) At both test positions the centroid of the pixels over half the frame's peak lies within
  `relight.haloCentre` px of the bulb's foot. (b) Along the frame row through the foot, the halo alone fits the ortho
  closed form `haloIntegral(sqrt(d^2 + r^2), -L.z, Infinity)` (r the bulb's radius) scaled by its least-squares K, with
  misfit sqrt(sum (y - K m)^2 / sum y^2) under `relight.haloFit`. (c) Over the bare ground (coverage 0, two texels in)
  the halo alone is above 0 at every pixel, and with the lamp at level 0 it is 0 at every pixel. A page with no bare
  ground at all (no sheet texel under 1 - `relight.fullCoverage`, counted before the two-texel erosion) skips the
  first half and names it, "bare ground: none on this page; shown on test/pages/halo" (the owner's ruling, Task 29:
  bar 01 is paper edge to edge); the level-0 half still reads and judges. (d) Along (b)'s row,
  on the pixels where the fitted closed form moves at least `banding.smoothMax` per px (the slope floor), each run of
  equal 8-bit values (round(255 x y)) is divided by the run a perfect ramp of the fitted closed form makes at the run's
  centre, max(1, 1 / (255 x slope)) px; the largest ratio is at or under `relight.haloBand`. A perfect ramp reads
  under 2 (whole-pixel runs against the ideal length); a flat top reads its width over the ideal run. Its camera rule is `{ maps }`: the fit is the
  ortho ray's, so under any other camera it reads partial and names the camera. Partial with no light in the air on,
  no air, the foot off the frame, or bare ground the erosion leaves no pixel inside ((c)'s first half). Proven on test/pages/halo; faults `halo-fixed`
  fails (a), `scatter-march-no-jitter` fails (d) (and (b)). The banding check alone does not catch that march under
  the ortho camera: its flat top is smooth, and the finish's grain and dither break its runs.
  bounce (the `relight` check, on a page with a key that has a `bounce` and faces turned from `up`; no light declares
  it, so a page lists it in `bar.json`; `src/checks/laws/bounce.ts`): read with the grain at 0, on fully covered pixels
  with no ink whose channels stay under the finish's shoulder (0.8 linear) with the key on. The bounce alone is the
  frame with it minus the frame with `setLight(i, { bounce: null })`, in linear light. Each pixel's `x = 1 - n.up` takes
  n from the sheet's height (the shade pass's central difference), turned by the page's tilt. (a) With the key at level
  0 the bounce keeps under `relight.bounceGone` of its light (mean luminance off over on). (b) The bounce's tint, its
  light over the key's own light on the same pixels per channel (a gain whose hue is the ground's: the key's colour and
  the albedo drop out), moves along the ground token's own change by more than `relight.bounceHue` of that change, in
  OKLab a and b over L, when the ground is swapped with the first accent (else the ink) through `setPalette`. (c) The
  least-squares line of the bounce's luminance on x rises by more than `relight.bounceSlope` of its mean (`b mean(x) /
  mean(y)`: 1 when the bounce is in proportion to `1 - n.up`, 0 when it ignores the face's turn). A bounce that adds no
  light with its key on fails all three. Partial with no light with a bounce on, a key at or under the ground's
  horizon, fewer than 400 read pixels with n.up under 0.9 (a flat page under up at +z, test/pages/bounce `?flat=1`), or
  x spreading under 0.02; (b) is partial when the swap cannot move the ground's colour. Proven on test/pages/bounce (a
  ribbed wall, up at +y) and test/pages/bounce-card (a ribbed card held tipped 45 degrees, up at +z).
  fill (the `relight` check, on a page with `lights.sky` and a light that masks its own light: a cast `shadow`, a `gobo`,
  or both; no light declares it, so a page lists it in `bar.json`; `src/checks/laws/fill.ts`): read with the sky at
  `mirror: 0` and the grain at 0. The key is the first light that is on and masks its light; a gobo is its shadow on a
  flat sheet. Each pixel's key share is (Y_on - Y_off) / Y_on, the key on and at level 0. On the material slot with the
  most pixels in the key's shadow (fully covered, no ink; a pixel any masking term darkens at all against that term off,
  `shadow: null` or `gobo: null`, the union when the key has both), the shadow's pixels
  and the slot's highest tenth of key share are compared as colours in OKLab a and b over L (summed over the set; a
  dimmer copy of a colour keeps it, and a black pixel adds nothing). Under 400 shadow pixels it is partial (too few for
  the grain to average out). (a) The shadow sits nearer the sky light's colour (what a face along up gathers from the
  sky, from the page's tokens) than the high tenth by more than `relight.fillShift`; a shadow black with the sky on
  fails; the line prints the plain mean OKLab b drop, which a warm key and a cool sky make positive. (b) With the sky
  at `fill: 0` that shift's size is under `relight.fillGone`. (c) The sky's colour as the shadow shows it moves toward the
  sky's new colour by more than `relight.fillMove` when the tokens at the sky's `zenith` and `horizon` are swapped
  through `setPalette`. That colour has the slot's own colour divided out: per channel, the sky's own light on the
  shadow (fill on minus off, linear, summed) over the key's own light on the same pixels with every masking term off
  (summed; pixels over the finish's shoulder left out), times the key's colour from the tokens. So a swap that moves the
  paper's own tone (a sky on the ink and the ground) still reads the sky's move. Every frame is shot again under the
  swapped tokens. (c) is
  partial when a position is not on a token's stop, both sit on one token, or the swap leaves the ramp as it was: the
  ramp sorts accents by lightness, so two accents swapped change nothing. Put the sky's positions on two tokens of clearly
  different colour: the ink and one accent (test/pages/rig, test/pages/gobo). Two near-neutral tokens (the ink and the
  ground) move the sky's colour only about 0.0025 in OKLab a, b over L, under `relight.fillMove`, so (c) fails there:
  bar 01's day puts its sky on them and does not list fill. Partial with no sky, no light
  that casts or has a gobo, or under 400 pixels in its shadow.
  burn (the `relight` check, on a page with `fields.burn`; no light or material declares it, so a page lists it in
  `bar.json`): the page is frozen at five times across the bar's `alive` window, else t 1 to 5. (a) The burned share
  (`sheet()` grid cells with coverage under 0.5) never drops between neighbouring times by more than
  `relight.burnJitter`; a share that never changes is partial. (b) The same pixels, at a time their texel has `param`
  0 at full coverage and at the next time with `param` in (0, 0.5), the `lights.ember` at level 0 in both frames, lose
  more than `relight.scorchDrop` relative luminance on average. (c) With the ember on against off, on paper ahead of
  the front, by Euclidean distance to the nearest texel the burn has reached (param above 0; ground and holes are not
  the front): within 0.6 x `reach` the warmth (the OKLab a, b change toward the ember's own hue) is above 0; beyond
  1.2 x `reach` the frames match within `relight.ambientBand`; and the light the ember adds fades: its mean relative
  luminance gain in the outer quarter of `reach` over the inner quarter is under `relight.emberFade`. Under 400 pixels
  near, beyond, in either quarter, or in (b) is partial; a page with no ember reads (c) partial.
  iridescence (the `relight` check, under each key light with a highlight in turn, on the pixels of every material that declares it;
  colours compared in the OKLab chroma plane, a and b, so a white highlight that only brightens is not iridescence):
  (a) moving the key between its test positions, and tilting the surface by half its `max` (a page that tilts),
  each move the foil's colour per point (the mean of each pixel's own change) by more than
  `relight.iridescenceShift`; (b) under the key alone at detail 0, foil of one groove, groove share and grating
  u = |X.(l + v)| (0.0025 bins, the check's own geometry) reads one colour (its halves within
  `relight.iridescenceMatch`); (c) one second on, lights held at their place, it changes under
  `relight.ambientBand` where the sheet itself did not change (a surface that moves with the clock everywhere reads
  partial); (d) the two largest groups whose grooves run at least 30 degrees apart (the plan's value, compared on
  5-degree bin centres, so a true difference of about 25 to 35 degrees) differ by more than
  `relight.iridescenceApart`; (e) within one groove, two u bins at least 0.02 apart differ by more than
  `relight.iridescenceSpread`; where no groove spans 0.02 in u (flat foil) the line says "(e) not read: no groove
  spans 0.02 in u" and (a) to (d) decide. A page with no key is partial. Known gap: a grating that ignores its
  declared spacing still makes colour a function of u, so it passes (a) to (e); the fix is a wavelength oracle
  (spacing x u through the CIE 1931 table, against the spacing `__paint.materials()` declares), a later phase.
  Second known gap: two groove groups mirrored about the key's heading have the same u, so a correct foil shows them in one colour and (d) fails with "its colour ignores the groove direction". A groove pattern whose two largest groups mirror at the test key can fail on a correct page (a smoke-test sticker with concentric rings did, at one seed). Copy the bar's own groove pattern, or read the (d) line's two groove angles before you change it.
  Thin film (a material with `film`) has its own branch; a page with both foil and film reads both, and the worse status
  decides. The film is binned by slot and optical path difference (OPD, 5 nm bins) at the key's declared place, and its
  colours are the tint (a / L, b / L in OKLab) of the key's highlight alone. The second key position turns the key 30
  degrees off its place. (a) That turn, and a tilt of half the `max` (a page that tilts), each move the film's colour
  per point by more than `relight.filmShift`; (b) one thickness and angle reads one tint: each bin of at least 400
  pixels is split by column, row and n.v, and each split's tint difference, less what the film's own ramp gives for the
  halves' difference in mean OPD, is within `relight.filmMatch`. The ramp there is the parabola through the bin and two
  neighbouring counted bins of its slot (both neighbours, else two on one side), never across a gap of uncounted bins;
  a bin with no such curve is not read; (c) one second on it changes under `relight.ambientBand` where the sheet, `param`
  included, did not change; (d) film D nm further along in OPD differs in tint by more than `relight.filmApart` (D is
  275 nm, capped at half the slot's OPD span, so a short ramp is compared over half its length); (e)
  the key's turn moves the colour along the film's own thickness ramp: the ratio it leaves undone is under
  `relight.filmSpread`, near 0 for an honest film and 1 for one that ignores the angle. A bin whose new OPD falls in a
  gap of uncounted bins is left out, as the ramp never measured a colour there. (e) reads only when the page's
  own (b) reading over the ramp's move is under `relight.filmSpread`; otherwise the line says "(e) not read: the key's
  turn moves the film along its own ramp too little to tell from the page's own noise" and (a) to (d) decide. A tilt
  does not shift film hue: it turns the surface, so the highlight moves and the hue holds. Known gaps: a film that
  ignores its `ior` or `range` passes (a) to (e); where (e) is not read, a film that ignores the angle passes; a
  reversed range passes the law; a page that drifts only part of its film passes (c) on the part that holds; a film
  whose counted bins lie only in runs of fewer than 3 neighbouring bins (separate uniform patches, say) has no ramp curve,
  so (b) is not read; an error that is a smooth function of thickness alone,
  or the part of a place error that runs along the ramp on the page, is taken for the ramp by (b).

Where coverage is 0 no material draws: the ground token shows, unlit, whatever the tones. Only a light that `emits` (`lights.ember`'s specks) adds to it.

## Lights

`lights` is `{ ambient, key, lamp, glow, throughWater, ember, sky }`.

- `lights.ambient(level)`: even light, colour D65 tinted 30% toward the ground. No law.
- `lights.key(options)`: a directional light. Options: `dir` (a direction from the surface toward the light: x right, y up, z toward the viewer),
  `level` (how bright a flat sheet is), `kelvin` (default 6504), `tint` (0..1 toward the ground's
  hue, default 0.15), `specular` (0..1, default 1; the relight check reads the highlight alone by
  switching it to 0), `follow` (tilt with the eased pointer: direction is `dir` plus follow times
  (pointer x - 0.5, 0.5 - pointer y, 0)), `shadow` (see `ShadowOptions`), `bounce` (see `BounceOptions`), `gobo` (see
  `GoboOptions`), `behind` (default false: `behind: true` puts the key behind the sheet; `dir` then
  points from the surface toward the light behind, with z below 0, and its light reaches the
  sheet's back by lambert on the back's normal, -n; it shows only through materials that pass light
  from behind, `materials.glass` and `materials.paper` with `transmit`, and gives no highlight; it
  takes no `shadow`, `bounce` or `gobo`, a RangeError, since each is a term on the front). Law:
  relief, shadow with a `shadow`, and gobo with a `gobo`; transmit alone when `behind`.
- `GoboOptions`: `{ pattern, height, scale, soft, sway?, panes?, aspect?, tilt?, frame? }` (a key's `gobo` option,
  exported from `lights/basic.ts` but not from the engine's index). A mask on a plane `height` short-side units above the sheet, in front of the key: a sheet
  point q reads the pattern where the ray toward the light crosses that plane, `q + height x l.xy / l.z` (l.z clamped
  at 0.02, about 1.1 degrees). So the pattern slides against the key's move, and the same turn throws it farther under a
  low light (`goboShift(height, dirA, dirB)` in `glsl/gobo.ts` gives the slide in short-side units, x right, y up).
  It is placed so that under the declared `dir` the pattern's centre falls on the sheet's centre, give or take the
  seed's offset. `pattern`: `"window"` (panes `scale` wide, with mullions 0.12 x `scale` wide and a frame; dark on the
  bars and all round the window) or `"leaves"` (light through a canopy, about `scale` per leaf). The window's own
  options, uniforms (changing them does not recompile): `panes`, `[cols, rows]`, whole numbers at or above 1 (default
  `[3, 3]`; an odd count centres a pane on the window's centre, an even count a mullion); `aspect`, a pane's height
  over its width, over 0 (default 1; a pane is `scale` wide and `aspect x scale` tall, and the mullions stay
  0.12 x `scale` wide on both axes); `tilt`, the window's turn in its own plane about its centre, degrees,
  counter-clockwise (default 0); `frame`, the outer frame's width as a share of `scale`, at or above 0.12 (default 0.12,
  the mullions' width; it is centred on the window's outer edge, as a mullion is on a pane's edge, so half of it falls
  on the outer panes and the dark border seen inside the window is `frame / 2` x `scale`; the other half joins the
  wall's shade. A thinner frame would show nothing, since the mullions already darken that edge, so it is a RangeError). The tilt turns the pattern only: the plane point less the seed's offset is turned about the
  window's centre, so the slide when the key moves is `goboShift`'s at any tilt. Any of the four on `"leaves"` is a
  RangeError that names it. With all four unset the window is the 3 x 3 square one. `soft`: the
  edge's penumbra per unit of height (0 is a hard edge). `sway`: the leaves' drift in a breeze, `sway x 0.25 x scale` on
  two slow sines (periods about 7 s and 10 s), seeded; 0 or unset is still. The seed moves the window by up to half a
  pane each way and picks the leaves. It multiplies the key's own diffuse and highlight only (GLSL `pkGobo`, under
  `PK_GOBO`, which the shade pass defines only when a key has a gobo; the key's `float gobo_$(Surf s)` returns it): the
  sky's fill, the key's bounce and every other light still reach its shadow. `null` or unset: none. Structural:
  adding or removing it recompiles; its numbers are uniforms. Test faults: `gobo-on-albedo` (the pattern multiplies the surface's colour), `gobo-fixed`
  (the pattern is read at q, so it does not slide), `gobo-tilt-slide` (the plane offset is added after the window's
  turn, so the slide turns with the tilt).
- `BounceOptions`: `{ level }` (a key's `bounce` option; the type is not exported). The key's light after it leaves the
  ground below: its colour is the key's colour times the ground token's (ramp stop 0), its strength follows the key's
  level and how squarely the key hits the ground, and a face at normal n gets the share `(1 - n.up) / 2` of it, the
  view factor of the ground (none on a face along `up`, all of it on a face turned straight down). The diffuse
  sum gains `colour x ground x level x max(dot(l, up), 0) x (1 - n.up) / 2` (GLSL `pkBounce`, under `PK_BOUNCE`, which
  the shade pass defines only when a key has a bounce; the key's `vec3 bounce_$(Surf s, MatOut m)` returns it, and the
  shade pass adds it after the key's own light). `level` 0..1 is the share of that light the ground returns; 1 is
  a floor that runs on past the frame. A key at level 0 gives none. `null` or unset: none. On a flat page under the
  default `up` every face looks along up, so the bounce shows nothing there. It reaches a face from the ground, not
  along the key, so the key's own shadow leaves it as it is and it is not counted in what the shadow takes from the
  bare ground (test/pages/bounce `?shadow=1`). Declares no law: a page with faces turned from `up` lists `bounce`.
- `lights.lamp(options)` and `LampOptions`: a spot. `at` and `aim` in the page frame with z as
  height above the sheet in short-side units. `cone`: half angle. `soft`: the soft edge inside
  `cone`. `level`: brightness of a flat sheet at the aim point. `kelvin`. `tint` (default 0.15).
  `specular` (default 1). Falls off as the inverse square of the distance from the bulb and adds
  nothing outside the cone. `shadow` (see `ShadowOptions`; it falls away from the bulb). `behind`
  (default false): `behind: true` puts the lamp behind the sheet, with `at` z below 0; its cone and
  falloff light the sheet's back by lambert on the back's normal, it shows only through materials
  that pass light from behind (as the key's `behind`), gives no highlight and takes no `shadow` (a
  RangeError). Law: falloff, and shadow with a `shadow`; transmit alone when `behind`. A lamp has no `follow`: a lamp that tracks the pointer
  needs the page's own frame loop that calls `painter.set({ lights })` with a new `at` and
  `aim` (bar 01 does this).
  `scatter` (0..1, default null): the share of the air's scatter the lamp shows as a halo, its light scattered toward
  the eye by `PaintOptions.air` along each pixel's view ray. The halo is the lamp's own colour and level times `scatter`
  times the air's scatter per short side (`air.density x air.metres`, as the haze's) times the isotropic phase
  function, 1 / (4 pi) (Pharr, Jakob and Humphreys, Physically Based Rendering, 3rd ed., chapter 11), times the bulb's
  intensity (`level x ref^2 / max(cos a, 0.2)`, ref the bulb's distance to the aim point and a the aim's angle from
  straight down: a point light of intensity I gives I cos a / ref^2 on a face, the same book's chapter 12, and `level`
  is that light at the aim point) times the light gathered along the
  ray, `haloIntegral(h, b, t) = (atan((t + b) / h) - atan(b / h)) / h`: h the ray's closest distance to the bulb, b
  the signed offset from the surface point to that closest point along the ray (`d . (P - L)`), t the ray's length.
  Under the ortho camera the ray runs from the surface point along +z to infinity, so the form is
  `(pi / 2 - atan(b / h)) / h`, with h the pixel's distance to the bulb's foot in the sheet's plane; under a
  perspective camera it runs from the hit point to the eye (t the distance), and a ray that misses the plane (the sky)
  runs from the eye outward to infinity, the same limit, so a bulb seen against the sky keeps its halo. The bulb is a ball of radius `HALO_BULB` (0.03 m, half an A19 bulb) over `air.metres`, so h becomes
  `sqrt(h^2 + r^2)` and the centre stays finite. The derivation and its checks against a 10 000-step sum are in the
  header of `src/engine/lights/lamp.ts` and `test/unit/halo.test.ts`. One arctangent per lamp: no march, no banding
  fix. The halo ignores the lamp's cone: it shows for the whole bulb (the closed form is a point lamp's; a cone-limited
  integral has no single-arctangent form). It is light in the air (`Light.inAir`), summed in its own `pkAirLight`, not
  in the emitted light. On a ray that meets the plane it joins where the emitted light does, after the coverage mix,
  over the sheet and the bare ground alike; in the linear output it adds to rgb and leaves alpha alone. Under a
  perspective camera with air the haze then dims it with the surface, by the share kept over the whole ray. That is the
  stated design, and it over-dims light scattered near the eye: the halo there is too dim by at most a share
  1 - keep(dist) of it. On a ray that misses the plane it is added after the visible sky, unhazed, as the sky is. The
  lamp is not `dome` (the sky law reads every `dome` light as a sun); `__paint.lights()` marks it `inAir: true`, and the
  sky law reads the dome as partial while it is on. CPU twins: `haloIntegral` and `haloLight(lamp, colour, air, aspect, point, view?, t?)` in
  `src/engine/lights/lamp.ts`. A `scatter` outside 0..1 or not finite, or on a lamp `behind`, is a RangeError; a
  `scatter` on a paint with no `air` throws `paint-kit: lights.lamp's scatter needs air` at `paint`, `Painter.set` and
  the hook's `setLight`. A lamp with no `scatter` compiles the shade text it did before the option. Structural: setting
  or clearing it recompiles. Test faults: `halo-fixed` (the halo round the declared bulb, so it does not move) and
  `scatter-march-no-jitter` (an eight-step march at fixed midpoints in place of the closed form). Every relight law
  but `halo` reads the lamp with its scatter at null ("The relight laws read the surface with the halo off"). A lamp
  with `scatter` declares the `halo` law beside falloff (and shadow).
- `lights.glow(options)` and `GlowOptions`: a soft coloured area light. `at`: `[x, y]` or a
  function of t. `radius`. `level`: what it adds to a white surface at its centre. `hues`:
  `"accents"` or up to 4 ramp positions 0..1. `tint`: 0..1, default 1. `follow`: sits at
  `at(t)` plus follow times (pointer - [0.5, 0.5]); 0.2 is a parallax shift, 1 puts it under the
  pointer. `behind: true` puts it behind the sheet: it then lights only materials that pass light
  from behind (`materials.glass`, `materials.paper` with `transmit`), `level` is the light reaching the glass's back at the centre,
  and the law is transmit. Otherwise the law is tint.
- `lights.ember(options)` and `EmberOptions`: the light of a burning front. `field`: the page's
  `fields.burn` (it must be in the page's fields). `kelvin`: `[edge, core]`, each at least 798 (the
  Draper point). `level`: what it adds to a white surface at the front. `reach`: short-side units.
  `pull`: 0..1 toward the nearest ramp stop, default 0.25. `span`: short-side units, the width the tint law's
  circle holds, centred on the page, default the sheet's width. It clips no light, so it must cover all the page's paper. The front glows in the core's heat colour
  (`kelvinToLinear`, pulled to the ramp, scaled to luminance 1, so brightness is `level` alone) and
  lights paper within `reach` of it on both sides, cooling to the edge's colour and falling to 0 at
  `reach` as a glow does. It lights nothing in the hole. Its `region(t)` is the circle that holds
  every pixel it lights. Law: tint. For a front across a whole frame that circle covers the frame,
  so the tint law has nothing beyond it to read and reads partial; a burn from a point, or a card
  narrower than the page that sets `span` to its width, gives it a frame beyond. The burn law's (c) reads the ember by distance from the front instead (see `Law`).
  `rim` (optional): `{ width, gain, kelvin: [edge, core] }`, a thin, hot line on the hole's edge. `width` is in short-side
  units and `gain` multiplies `level`. It is light the edge gives off, so the char's low albedo does not dim it, and it swells and breaks along the edge.
  `specks` (optional, needs the burn's `linger` above 0): `{ gain, density, box: [halfWidth, halfHeight], kelvin: [edge, core] }`,
  glowing points on the bare ground behind the front. `density` is the share of grid cells that hold a speck at detail 1 (above 0, at most 1); specks are fine structure, so detail 0 keeps about a third of them. `box` is
  the area that held paper, in short-side units about the page centre. Each speck cools and rises, and is out when the front has moved `linger` past it.
  Rim and specks scale with `level`, so an ember at level 0 gives no light. The specks use `Light.emits`: the shade pass adds a light's `pkEmit` after the coverage mix, so it shows on the bare ground.
- `lights.sky(options)` and `SkyOptions`: the surround. Light from every direction above the horizon, as radiance by
  direction: a gradient from `horizon` to `zenith` (two ramp positions) by the direction's cosine to `PaintOptions.up`,
  scaled by `level`; nothing below the horizon (the ground's light is a bounce's). It lights every surface as a fill:
  its radiance gathered over the half of the sky the surface faces, in closed form, `horizon (1 + c) / 2 + (zenith -
  horizon) (2 / (3 pi)) ((pi - theta) c + sin theta)` for a normal at angle theta (cosine c) from up, so a face along
  up gathers `horizon + 2/3 (zenith - horizon)` (`skyGather` is the TypeScript twin, `skyRadiance` the radiance's). It
  is what a mirror reflects: `m.mirror * pkSchlick(m.f0, dot(n, view)) * pkSurround(reflect(-view, n))`, 0 on every
  material until it sets `mirror`. `fill` and `mirror` (0..1, default 1) scale the two terms, so a law reads one
  alone. The shade pass stitches its GLSL under `PK_SURROUND` before the materials: any part may call
  `vec3 pkSurround(vec3 dir)`; the haze (`PaintOptions.air`) reads it toward the horizon. At most one surround per paint: a second throws at `paint()`, naming both. No law of
  its own: a bar with a sky and a casting key lists `fill`, and a bar with a perspective camera and a horizon in frame
  lists `sky`. It emits (`Light.emits`): under a perspective camera a ray
  that misses the sheet's plane sees its radiance along the ray, opaque, with no other light on it; `level` scales it
  with the fill and the reflection, and `fill` and `mirror` do not touch it. Under the ortho camera no ray misses the
  plane, so the sky shows only as fill and as reflection, and its source holds none of the emit path.
- `lights.artistSky(options)` and `ArtistSkyOptions`: an artist-set sky, a surround in `lights.sky`'s slot (id `"artistSky"`,
  `emits`; at most one surround per paint). Its radiance toward a unit direction w, with u = dot(w, up), is
  `Z t + H (1 - t) + W ((1 + a) / 2)^q exp(-u / uW) + C exp(-gamma / gc)` with `t = 1 - exp(-u / uB)`, `a` the cosine of the azimuth
  between w and the sun about up, and gamma the angle to the sun. Options: `zenith`, `haze`, `warm`, `sol` (Z, H, W, C), each a tone
  `{ token, strength }`: `token` is a key of `fromPage`'s `named`, read from the palette on every resolve (so it follows `setPalette`
  and the colour scheme), set to Rec. 709 luminance 1, times `strength`, times `level`; `sun` (the direction the page gives
  `lights.sun`); `shape` `{ uB, uW, q, gc }` (uB and uW sines of elevation, q the azimuth power, gc in radians: a page in degrees
  converts); `level`, `fill`, `mirror` (default 1, written into `props`); `below`: `"none"` (default, 0 under the horizon, as
  `lights.sky`) or `"bounce"` (a second bounce off the mean sea: `F(c) x L` of the ray mirrored about up, read at elevation
  `max(-u, 1e-5)`, `F = 0.02 + 0.98 (1 - c)^5`, c = -u; it meets the sky at u = 0 up to that floor). Options are checked at the call
  (`RangeError`s naming the field: a missing tone, a non-finite strength, `below: "mean"`). The fill is the radiance gathered
  numerically over 32 cosine-weighted Hammersley taps, so an even sky of radiance 1 gives 1. The TypeScript twins are `artistRadiance`
  and `artistGather` (float64; `artistColours` resolves the tones); `surroundOf` and `surroundBright` dispatch to them. The test fault
  `artist-sky-stale` keeps the first resolve's named colours. Under `below: "bounce"` the light declares the `conserve` law
  (`src/checks/laws/conserve.ts`: below the horizon the sky never exceeds the sky it mirrors, follows F, and meets the sky at
  the horizon; the next paragraph says how it reads); under `"none"` it declares none. Its engine faults
  `conserve-clamp` (the sky at elevation 0.004 at full radiance), `conserve-zero` (0 below) and `conserve-mirror-one` (F = 1)
  and `conserve-fill-double` (the fill's gather counted twice, in `pkSurroundFill`) sit behind `PK_FAULT_CONSERVE_*`. The radiance's azimuth power takes `max(0.5 (1 + a), 0)` as its base, so float32 rounding of `a` at
  azimuth 180 never gives a negative base. The sky, haze and mirror laws read it too (the mirror law's (c) swaps its
  zenith's and haze's named tokens).
  The `conserve` law reads no frame (`CAMERA_MAPS.conserve` is null): it sends directions through `__paint.surroundProbe`
  (no sun disc or glow in the probe), at 4 azimuths (the sun's, +90, +180, +270 degrees about up) and 9 elevations below the
  horizon, 0.25 to 40 degrees. (a) The sky is made even (`haze` set to the zenith's tone, `warm` and `sol` strengths 0, through
  `setLight`): every ratio of below to above is at most `1 + relight.conserveBound`, |ln(ratio / F(u))| is under
  `relight.conserveFresnel` (F(u) = 0.02 + 0.98 (1 - sin u)^5; this is what catches a Fresnel of 1, whose ratio holds the bound
  at equality), and the fill at normals tilted 0 to 85 degrees is at most `1 + conserveBound` of the sky. (b) The same two limits
  on the page's own sky, below over its mirror m = w - 2 (w . up) up. (c) At 0.05 degrees either side of the horizon,
  |below - above| / above is under `relight.conserveSeam`. Partial when the sky is not `lights.artistSky` with `below: "bounce"`
  at a level above 0, or the page has no probe. `readConserve(ctx)` is the reading and `conserveVerdict(r, limits)` the pure
  verdict; test/pages/conserve is the page.
- The surround's shared chunk (`src/engine/lights/surround.ts`): every surround (`lights.sky`, `lights.studio`)
  defines only its own GLSL `vec3 pkSurround(vec3 dir)` (its radiance seen from the sheet's centre: the haze, the fill
  and the visible surround read it), `vec3 pkSurroundAt(vec3 p, vec3 dir)` (seen from sheet point p, short-side units,
  the sheet's frame, z = 0: the reflection reads it; the sky, at infinity, returns `pkSurround(dir)`) and
  `vec3 pkSurroundFill(vec3 n)` (its light on a face, cosine-weighted, over pi), with `u_$_fill` and `u_$_mirror`.
  `surroundTerms(diffuse?)` adds the rest, shared: `pkSurroundP(s)` (the pixel's sheet point, `vec3(s.q, 0.0)`), the
  visible surround `pkSkySeen` (`SURROUND_SEEN`), the reflection over the slope spread `pkSurroundSpread` (perspective)
  and `light_$`: diffuse `fill x pkSurroundFill(n)`, spec `mirror x m.mirror x Schlick x pkSurroundAt(pkSurroundP(s),
  reflect(-view, n))`, mixed toward the blurred reflection by `m.blur` where a material blurs. On foil (`m.diffract`
  under PK_GRATING) the spec is `(1 - diffract) + diffract x FOIL_ZERO_ORDER` x that (the plain share and the grooves'
  zeroth order: `FOIL_ZERO_ORDER` 0.1 in foil.ts, builder, J_0(1.841)^2 of a thin sinusoidal phase grating at its
  brightest first order, Goodman, cited from memory) plus `diffract` x the grating share: `gratingSpec` with the
  surround's brightest direction as the light, times its light (not scaled by the surround's `mirror`, so the
  reflection-alone difference cancels it; its light carries the surround's `level`). This file imports neither `sky.ts` nor `studio.ts`.
  The roughness blur (Phase 4 Task 32, in closed form since part C; derived in the file's header): `pkSurroundBlur(s, m)`,
  under PK_SURROUND_BLUR (defined when a page has a surround and a material that sets `m.blur` or prints ink), averages
  the surround over specLobe's own lobe about the mirror ray, read once per pixel. The lobe is a Gaussian in slope
  (round: 1 / sqrt(e), e = mix(8, 128, 1 - rough), which keeps the lobe's variance with its Jacobians; streaked:
  (ax, ay) / sqrt(2) in specLobe's frame, exact). The mirror ray moves twice the facet's slope, so the blurred ray is
  r0 + x1 g1 + x2 g2 with x a unit Gaussian (TS `blurRay`). Each surround reads it in closed form
  (`pkSurroundBlurAt(p, r0, g1, g2)`, TS `skyBlur`, `studioBlur`): the sky's clamped gradient in u = dot(dir, up) by Phi
  and its density at u = 0 and u = 1 (`pkBlurGradient`, u's mean pulled by exp(-spread / 2)); the studio's walls by
  Phi(mu / sigma_u) and each panel by the product of two differences of Phi along its axes, the hit's covariance
  projected onto them, the soft edge folded in as its variance edge^2 / 20 (`STUDIO_EDGE_VAR`). Phi is Abramowitz and
  Stegun 7.1.26's erf. Schlick is read once at the mirror direction. Part A's 128 filtered taps (`surroundBlur`,
  `blurTaps`, `studioRadiance`'s `cone`) stay as the TS reference, unit tests only. The bound against them: the unit
  rows (test/unit/reflect.test.ts) hold the strip row at 128 taps (summed light 1%, width 5%, any point 9%) and the studio room on a
  20 x 12 grid; the figures that follow, against 1024 taps and a 40 x 25 grid, come from part C's report run, not from a unit row. On the reflect
  page's strips, against 1024 taps, summed light within 0.6%, width 5 to 8%
  narrower, any point within 7.5% of the peak, and the move between the tilts mirrorShift's within 0.03 px (the taps
  overshoot it by 3 to 6 px); on the studio room, round lobes within 3% of f0 x the brightest panel at every point, a
  streak along a panel's axis 5.1%, a streak at 45 degrees to the axes 15.2% (the dropped correlation: at a corner up to
  asin(rho) / (2 pi) of the panel's light); the sky within 5.4% for roughness up to 0.7 and views up to 40 degrees,
  10.4% at 70 degrees. A limit: where the slope spread sigma reaches about 0.35 (a round lobe at roughness 1; the ray spread +-40
  degrees) the linear ray fails, up to 19% off at a 40-degree view and 48% near the horizon at 70 degrees; about 0.15 (a round lobe at
  roughness 0.7) is validated. The limit is sigma, not the roughness: a streaked lobe (sheen's at every anisotropy, and denim's) has sigma = rough (1 + aniso) / sqrt 2 along the grain.
  No page blurs there today; bar 02's sheen (roughness 0.28, anisotropy 0.5, sigma about 0.30) is one to measure before it gets a surround. Cost: the reflect page's shade
  frame 0.64 to 0.87 ms at 1440 x 900 on an M2 Max (0.05 ms without the studio), where the taps cost 8.1 ms.
  The brightest direction (`pkSurroundBright(out dir)`, under PK_GRATING; TS `surroundBright(light, ramp, up)`,
  `skyBright`, `studioBright`): the sky's is up with pi x its gather on a face square to up (the length of its net flow
  of light); the studio's is the panel with the most luminance x solid angle, its centre's direction from the sheet's
  centre and its radiance x solid angle (none lit: up and 0). Faults in the blur: `reflect-painted` (the blurred
  reflection added to the colour after the tilt), `reflect-fixed` (the untilted normal), `reflect-half-tilt` (a normal turned half as far as the tilt: the image moves the right way by about half),
  `reflect-with-tilt` (the
  blurred ray's sideways part flipped), `reflect-unkept` (the Gaussian's normalisation dropped, the read scaled by the
  lobe's slope area 2 pi sigma1 sigma2). The faults that break a shared term live there (`fresnel-constant`, `fresnel-exponent`,
  `fresnel-albedo`, `fill-shadowed`, `fill-gobo-shadowed`); `fill-painted` and `sky-fill-unscaled` read the sky's own
  colours and compile only on a sky page. The TS side, in `src/engine/lights/surround-twin.ts` (exported from the engine index as before), `surroundOf(light, ramp, up)` (a function of sheet point and
  unit direction, colours resolved once) and `surroundAt(light, ramp, up, p, dir)`, dispatch on the light's id to
  sky.ts `skyRadiance` or studio.ts `studioRadiance`, so a law predicts the reflection from the tokens; the `mirror`
  law reads it. The `fill`, `haze` and `sky` laws read `lights.sky`'s zenith and horizon and are partial on a studio,
  with that reason; `__paint.sky()` reports a studio's walls as both colours; the fault `fill-grey` recolours only a sky.
- `lights.studio(options)` and `StudioOptions` (`{ level, walls, distance, panels, fill?, mirror? }`): the second
  surround, a room of bright panels on even walls, centred on the sheet's centre, lengths in short-side units. The
  walls: one even radiance, `rampAt(walls) x level`, toward every direction above the horizon about `up`, 0 below (the
  ground is the bounce's). `panels`: at most 4 (`STUDIO_PANELS`; a fifth throws a `RangeError`), each `{ dir, size,
  kelvin | hue, level }`: its centre sits at `distance x dir` (dir normalised) with its face toward the sheet's centre,
  width along `up x dir` and height up projected onto the face (straight overhead, the sheet's x axis); `size` is its
  angular width and height in degrees seen from the sheet's centre, each in (0, 180), so its half-extents are
  `distance x tan(size / 2)`; its colour is `hue` (a ramp position) or `kelvin` (a temperature tinted toward the palette
  by lights.key's default tint 0.15, `paletteLight`), exactly one, times the panel's own `level` times the studio's `level`
  (the studio's `level` scales the whole room, so `setLight(i, { level: 0 })` switches it off like any light; a panel's
  `level` is relative to it). Before the palette is read every colour is D65; `resolve(ramp)` rebuilds them all, so a token
  change reaches walls and panels within one frame. Because the panels sit at a distance, a flat mirror shows a panel at
  one spot that slides as the surface tips. A ray from sheet point p meets a panel's plane; inside the rectangle it reads
  the panel, faded to the wall over a soft edge of one degree seen from the sheet's centre (`STUDIO_EDGE_DEG`, builder:
  wide enough that the edge never stairs from pixel to pixel, about a seventh of the studio page's smallest panel
  half-extent). A panel
  overrides the wall where hit, never adds to it. The fill reads the room from the sheet's centre: `W (1 + c) / 2` (the
  sky's closed form with zenith = horizon; c the normal's cosine to up) plus, per panel, `(P - W) x Omega x
  max(dot(n, dir), 0) / pi`, a panel replacing the wall it covers, with `Omega = 4 asin(sin a sin b)` the rectangle's
  exact solid angle from its half-angles a, b (`panelSolidAngle`). The point-panel cosine reads the panel term high by
  Omega / |V| - 1 (V the panel's vector solid angle) for a panel wholly in front of the face: under 1% up to 22 x 16
  degrees (19 square); a panel straddling the face's horizon adds up to the term times the sine of its half diagonal.
  Options checked at the call (`RangeError`s, named as the sky's): a non-finite or negative `level` or panel `level`, a
  `distance` at or below 0, `kelvin` and `hue` both or neither, `size` outside (0, 180), a zero `dir`; a panel at or
  below the horizon about `up` throws at `paint()` (`checkStudioUp`: no floor lights). One program for 0 to 4 panels:
  four uniform slots, an unused one at level 0 and half-extent -1 (`pkStudioPanel` returns 0 for it at any `distance`), so `setLight` on panels never recompiles. It emits as the sky does:
  under a perspective camera a ray that misses the plane sees `pkSurround(-view)`, the room from the sheet's centre
  (the eye is not there, so the visible panels' places are the centre's view). TS twins: `studioColours`,
  `studioRadiance` (of `pkSurroundAt`), `studioGather` (of `pkSurroundFill`), `panelFrame`. `panelPixel(panel, normal,
  view, { distance, w, h })`: where a panel's centre shows in a flat mirror, closed form (the mirror ray r = reflect(-view,
  normal), the sheet point p = C - (C.z / r.z) r for the panel's centre C, then p to a `w` x `h` frame pixel, x from
  the left, y from the top), null when r.z <= 0, the panel is behind the ray or p is off the sheet.
  `mirrorShift(tiltA, tiltB, { panel, distance, w, h })` (`src/checks/laws/ctx.ts`): a panel's reflection's move on a
  flat card between two tilts, frame px, exact from `panelPixel` with each tilt's normal from `turnOfTilt` and the eye
  at +z; null when the centre is off the sheet at either tilt. The move is exactly linear in `distance`; for small
  tilts it is twice the tilt's change in radians times distance x d_z (the plan's form, its panel-at-infinity limit). No law of its own;
  a page with water lists `mirror`, and a page with a tilt and glossy slots (sheen, foil, film, or a paper with a `varnish` above 0, read from its props) lists `reflect`.
  The `reflect` law (`src/checks/laws/reflect.ts`): under the ortho camera, the brightest panel's image on each
  glossy slot, (A - B) - (W - Wb) with the studio at `fill: 0` (A), also `mirror: 0` (B), and both again with every panel
  at level 0 (W, Wb), over fully covered ink-free px under the finish's shoulder, at tilts [0, -6] and [0, 6]: (a) its
  centroid moves within `relight.reflectShift` px of `mirrorShift`, and along it; (b) one second later at one tilt the
  frame is equal; (c) with `mirror: 0` the frame on glossy px with no grooves matches the frame at `level: 0` within
  `relight.reflectGone`; (d) across one material's slots by rising `rough`, the band's width rises and its light per
  column stays within `relight.reflectEnergy`. A grating's grooved px stay in (its grating share cancels in both
  differences), a slot grooved whole too: its grooves' zeroth order mirrors (`FOIL_ZERO_ORDER`), so (a) and (d) read it
  as any glossy slot; (c) reads only px with no grooves. (a) reads only the slots the panel's image fits along the move
  ("measure only if fits", `reflectFits`): at both tilts, every line along the predicted move that crosses the slot
  inside the grown image's across range holds the grown image's whole extent along the move, on the frame. The slot's
  shape is (a)'s read set, so its ink and over-shoulder px are holes. The grown
  image is the panel's sharp image (`panelImage`, its corners carried along the mirror ray) widened by k sigma at each
  end, k = `REFLECT_FIT_K` = 2 (builder: +-2 sigma holds 95.4% of a Gaussian's light). Sigma in px is the blur's spread
  on the sheet: the lobe's slope sigma (`blurSlopeSigma`, the wider of `blurFrame`'s widths, the GLSL's: 1 / sqrt(mix(8,
  128, 1 - r)), r the varnish's blurRough or the slot's rough; a streak's wider axis), times 2 (the ray turns twice the facet), times the distance
  along the mirror ray to the panel, times the frame's short side. A clip across the move cuts the same lines at both
  tilts, so it biases neither the move along it nor the across part (still checked against the predicted ~0). A glossy
  slot whose image sums to 0 or less at a tilt fails (a), fit or not, before any partial. With no slot that fits, (a)
  is partial and names each slot and why (a hole on the image's path, or the image longer than the
  slot). Measured: `reflect.fitGap<slot>`, the smallest gap along the move (px, below 0 where it crosses). Partial with
  no studio, no tilt, another camera or no glossy slot. Faults `reflect-painted` (c), `reflect-fixed`,
  `reflect-with-tilt` (a, on direction) and `reflect-half-tilt` (a, on the shift limit), `reflect-unkept` (d). Proven on test/pages/reflect. Fault `studio-panel-baked` (each panel's colour resolved once against the first
  ramp, the walls still follow; a TS branch in paint.ts) leaves the reflection's colour still under a token change.
  Proven on test/pages/studio.
- `lights.sun(options)` and `SunOptions` (`KeyOptions & { disc?, hue?, glow? }`): the sun, a light of its own of the key's kind. It
  takes `lights.key`'s options (`dir`, `level`, `kelvin`, `tint`, `specular`, `follow`, `shadow`, `gobo`, `bounce`) and
  has the key's two test positions (the second swings `dir` 60 degrees about the view axis; the sky law, when that puts any of the disc off the frame (its centre or its rim, the disc's `disc` radius in degrees), uses the largest swing under 60, found in 0.5 degree steps from 60, that keeps the whole disc in the frame, names it in part (c) as "key B: swung N degrees to keep the sun in view", and reads partial when no swing above 0 keeps the whole disc in; `moveLight(i, 1, swing)` takes the angle); `id` "sun"; `laws` the key's plus `headroom`. `disc`: the disc's radius in degrees,
  in (0, 90), default 0.27 (`SUN_DISC`, the real sun's). One light drives its diffuse light, its highlight and glitter,
  its shadow, its bounce, and (under a perspective camera) its disc and the glow round it in the visible sky: moving it
  moves all of them together. The sky light holds no sun. `hue`: the key of a named page token (`fromPage({ named })`): the sun keeps the luminance kelvin x tint x level gives, with the token's hue (the token set to Rec. 709 luminance 1, times that luminance); read from the palette on every resolve, so a page without the token gets an Error naming the key at paint time, and a changed token moves the sun. `glow` (default true): false sets the glow's peak to 0, so the dome outside the disc gets nothing from the sun, for a sky that carries its own circumsolar light; the shade text is the same either way (the peak is a uniform). `sunDome` takes `glow` as its last argument.
  - At or below the horizon (`dot(dir, PaintOptions.up) <= 0`; with the default up, `dir` z <= 0) it gives nothing:
    no direct light, no highlight, no shadow, no bounce, no disc and no glow; no term divides by zero there.
  - The disc: a ray that misses the plane within `disc` degrees of `dir` sees radiance `SUN_DISC_GAIN` (1024) x S per
    channel, where S = colour / max(dir z, 0.2) is the light a white face turned square to the sun gets (`colour` is its
    kelvin tinted toward the palette, times `level`). Builder: a real disc is pi / Omega x S, about 45 000 x S at 0.27
    degrees, which overflows binary16's largest finite value (65504) in the half-float linear target; 1024 is the
    largest power of two that keeps a level-4 sun at reference 0.2 finite at twice its level (1024 x 20 x 2 = 40960). Far above 1.0 in linear
    output; in display output it rolls into the shoulder and reads as pale, with no bloom.
  - The glow of low air round it (builder): on a cap of `SUN_GLOW.radius` (10) degrees, S x A x ((c - C) / (1 - C))^2,
    c the cosine to the sun and C the cap's, A = 3 k / (2 (1 - C)), so its light over the sphere is the share
    `SUN_GLOW.share` (k = 0.1) of pi S whatever its radius. It does not read `air`, and the haze (Phase 4 Task 26) does
    not tie them: the glow's numbers are builder values the owner reviews in Task 30, and tying them to `air` now would
    change them before that review. The haze's added light is the sky light's alone, since no light can read another.
  - Both are added to the emitted light after the visible sky's (`Light.dome`, `PK_DOME`): under the ortho camera
    neither compiles, and the sun lights as a key does. Without `lights.sky` the disc shows over the bare ground.
  - `sunDome(colour, dir, w, up, disc?)` is the disc and glow along a unit ray `w` on the CPU (the GLSL's twin), and
    `sunDiscPixel(camera, dir, view)` (camera.ts) is where the disc's centre lands: `sheetToPixel`'s maths on a direction
    (a point at infinity), null under ortho or behind the eye. `skyData` builds `__paint.sky()`.
  - A RangeError for `behind` (below the horizon it gives nothing), a `dir` that is not three finite numbers not all 0,
    and a `disc` outside (0, 90).
- `lights.throughWater(light, options?)` and `ThroughWaterOptions`: wraps a key, a lamp, a glow or a sun
  and filters it through the water field, drawing moving caustic lines on what lies below. Of a sun it takes the light, not
  the disc in the sky. It refuses a light with a term it cannot carry (a shadow, a gobo, a bounce, `behind`, a lamp's
  `scatter`), an ember that glows by itself, and a whole sky or a studio: add that one beside it.
  `caustic` 0..1, default 1. Law: caustic. The law reads it with every absorbing water slot's `absorb` off (absorption
  scales its on and off frames alike, so it only moves the dark floor's pixels under the read's floor of 0.01 linear).
- `ShadowOptions`: `{ soft, ground? }` (the shape of a light's `shadow` option; the type is not exported). The light casts
  a shadow from the sheet's height, in the
  shading pass: it falls on the side away from the light, moves against it, and softens with the
  blocker's height above the receiver. `soft`: short-side units of penumbra per unit of that height
  (0 is a hard edge). `ground` (default false): the shadow also darkens the bare ground (coverage 0)
  by a multiply, never lighter; without it the bare ground stays unlit. At most one light per paint
  casts: a second throws at `paint()`, naming both. `lights.throughWater` takes no casting light.
  Text ink is not height and casts nothing. The march reaches 0.0625 short-side units up (the 8-bit
  sheet's height range), so on a float sheet a taller surface casts as if it ended there.
  The shadow law reads partial when the sheet's height shades under `relight.shadowNone` of the frame at a test position: a small, thin raised piece leaves no shadow to judge (a round sticker of radius 0.17 and lift 0.008 shaded 0.17%; bar 10's card, lift 0.012, shades about 0.45%, so it sits close to the floor). Keep the bar's size and lift, or make the piece larger or higher, before the first run.
- `Light`: the contract: `{ id, glsl, uniforms, laws, props, resolve?, with?, testPositions?,
  pointer?, frame?, behind?, shadow?, region?, emits?, surround?, bounce?, gobo? }`. `emits: true`: the light's GLSL adds
  to `pkEmit`, which the shade pass adds after the coverage mix (`PK_EMIT`); on a surround it means the visible sky
  instead, compiled only under a perspective camera (`PK_SKY_SEEN`): its GLSL defines `vec3 pkSkySeen(Surf s)`, and a
  ray that misses the plane draws that alone, opaque. `bounce: true`: the light's GLSL also
  defines `vec3 bounce_$(Surf s, MatOut m)` (a key with a `bounce`, calling `pkBounce`), so the shade pass defines
  `PK_BOUNCE` and adds it to the diffuse sum after the light's own light, outside its shadow. `gobo: true`: the light's GLSL
  calls `pkGobo` on its own diffuse and highlight (a key with a `gobo`), so the shade pass defines `PK_GOBO` and stitches
  `pkGobo` in. `dome: true` (with `emits`): the light emits into the dome (`lights.sun`): its GLSL defines `vec3 dome_$(Surf s)`
  under `#ifdef PK_DOME`, compiled only under a perspective camera, and a ray that misses the plane adds it to the emitted
  light after the visible sky's (`pkDome`). `inAir: true`: the light puts light into the air the eye looks through
  (`lights.lamp` with `scatter`): its GLSL adds to `pkAirLight`, compiled only when a light sets it (`PK_AIR_LIGHT`),
  which the shade pass adds before the haze where the ray meets the plane and after the visible sky, unhazed, where it
  misses. Not `dome`: the sky law reads every `dome` light as a sun. `surround: true`: the light is the surround
  (`lights.sky`, `lights.studio`); its GLSL defines `pkSurround`, `pkSurroundAt` and `pkSurroundFill` (the shared
  chunk, above), and `__paint.lights()` marks it. `region(t)`: where the light falls at paint time
  `t`, as a circle `{ at, radius }` (`at` in page fractions, y down; `radius` in short-side units),
  for the tint law; unset, the law reads `props.at` and `props.radius` (a glow). The tint law reads
  each light that declares tint in its turn, and is partial when no pixel lies beyond 1.2 x its radius.
  A light's `resolve` result replaces its `uniforms` (it does not merge), so a `resolve` returns
  every uniform. A page never writes its own light: the palette check flags it.
- `lampSheetPoint(lamp, aspect, offDeg?, across?)`: where a ray from the lamp, turned `offDeg`
  degrees off its aim, meets the sheet; a page-frame point or null. Used by checks.
- `lampRingPoint(lamp, aspect, offDeg, azimuthDeg)`: the same for a ray `offDeg` off the aim at
  `azimuthDeg` around it (0 along away from the lamp's foot, 90 across toward screen right, 180
  along toward the foot, 270 across left); at the quarter turns it equals `lampSheetPoint`. Used
  by checks (the falloff law's outside probe). The probe reads the lamp's ring at 1.5 x its cone
  angle; when no point of that ring lands on the page (a high bulb throws it past the page's
  edge), it steps the ring down by 0.05 to 1.05 x and takes the first point whose whole patch lies
  outside the cone. The gate line names the ring it read ("at 1.4 x cone"). When none lands, the
  falloff law is partial.
- `pageToSheet([x, y, z], aspect)` and `sheetToPage([x, y, z], aspect)`: convert between the page
  frame and sheet space (x right, y up, short-side units, centred).

## Pointer

The engine owns a lagged copy of the page's pointer, stepped on fixed 1/60 s ticks so `setTime`
replays it. Lights with `follow` read it.

- `PointerOptions`: `ease` (share of the way to the target per tick, 0..1, default 1 = no lag)
  and `rest` (where it rests before input, default `[0.5, 0.5]`).
- `PointerStop`: `{ t, x, y }`: at time t the pointer is at (x, y).
- `easeOfTau(tau)`: the per-tick ease for a lag with time constant `tau` seconds.
- `pathAt(path, t)`: a path's position at t (straight lines between stops).

### Tilt: `PaintOptions.tilt = { max, drive }`

The eased pointer tips the surface about the canvas centre by up to `max` degrees (0 to 89): the centre is flat, a
canvas edge gives `max`, and past the edge it holds `max`. The shade pass turns the surface itself by that rotation R
(`tiltTurn` in `src/engine/pointer.ts`, the uniform `uTilt`): after the material, the normal (with its micro relief)
turns by R, and so do the grooves where a highlight lays them into 3D (the anisotropic lobe and the foil's grating).
The eye stays where the camera puts it (`Surf.view`: +z under the ortho camera), the lights stay where they are, and no geometry moves: the sheet, the shadow march
and the text stay put. A card tipped under fixed room lights works this way, so a tilt moves a highlight and a foil's
colour about twice as far per degree as turning the eye alone would, and the diffuse light changes too: the card
brightens as it turns toward a light and dims as it turns away (the owner's pick at bar 10's look review, Phase 2 Task 16;
Task 11 turned only the view). A tilt is `[a, b]` in degrees: `a` about the vertical axis, positive when the right
side goes away from the viewer; `b` about the horizontal axis, positive when the top goes away.

- Sense: the pointer pushes the side it is on away, like pressing one side of a card held in the hand. Pointer right
  tips the right side away, so the card faces right; pointer up tips the top away, so it faces up. R is first `b`
  about the horizontal axis, then `a` about the vertical one: it turns the flat card's normal +z to
  (sin a cos b, sin b, cos a cos b) in the sheet's frame (x right, y up, z toward the viewer), and the eye, held, sits
  at (-sin a, -sin b cos a, cos a cos b) as the card sees it. The sign is one constant, `TILT_SENSE` in
  `src/engine/pointer.ts`.
- Limit: the card turns in its shading only. Its outline, its shadow and its text do not foreshorten or move, and a
  shadow does not follow the turn; at a large `max` a turned card is lit as a turned card but drawn as a flat one.
- Ease: the tilt has its own copy of the engine pointer with the page's `pointer.ease`, resting at the centre, so it
  steps on the same ticks and `setTime` replays it (a frozen page follows `setPointerPath`'s path too). When the
  pointer leaves the canvas (moves off it, leaves the page, or the window loses focus) the tilt eases back to `[0, 0]`
  by the same ease: each tick moves the ease share of what is left, never a jump. A page that tilts with `drive:
  "pointer"` sets `pointer.ease` under 1 (`easeOfTau`): `paint()` throws when it is unset or 1, since at 1 (no lag) a
  leave would snap the surface flat in one tick.
- `drive`: `"pointer"`, the pointer tips it; `"none"`, only the hook's `setTilt` does.
- Reduced motion: the tilt settles with the paint clock. The loop rests on one still frame, and pointer moves after
  that draw nothing.
- Turning tilt on or off recompiles the shade pass (the turn is then a uniform); a page without `tilt` draws as before,
  pixel for pixel, and a tilt of `[0, 0]` turns nothing.

## Colour

Every colour the engine paints comes from the page's tokens. All colours are linear sRGB triples
(`Vec3`). Mixing is in OKLab; gamut clipping reduces chroma at fixed lightness and hue.

- `fromPage({ ground, ink, accents?, named? }, el?)` and `PaletteSpec`: custom property names (`--name`,
  at most 3 accents). `named` maps a key (`/^[a-z][a-zA-Z0-9]*$/`) to a token a light reads by name (the
  golden sea's sky colours); named tokens do not count toward the 3 accents and never enter the ramp's stops.
  In `bar.json` they go in `palette.named`. Returns a `PaletteSource`. Throws on a token that is unset, not a colour or
  not opaque. The engine rebuilds the ramp when the tokens change (dark mode, a theme switch).
- `PaletteSource`: `{ read(), watch(onChange), tokens? }`.
- `PaletteTokens`: `{ ground, ink, accents, named? }` as property names.
- `Ramp`: `{ ground, ink, stops, named }`: `named` holds each named token's linear colour as the browser resolves it now
  (follows `setPalette` and the colour scheme like the ramp tokens); `namedColour(ramp, key)` reads one and throws
  `paint-kit: ... "<key>" ...` for a key the page did not name. Five stops; stop 0 the ground, stop 4 the ink, stops 1 to 3 the
  accents by lightness (empty stops are OKLab mixes).
- `Vec3`: `[number, number, number]`.
- `buildRamp(ground, ink, accents, named?)`: builds a `Ramp`.
- `rampColours(ramp)`: the ramp as CSS colour strings.
- `linearToCss(c)`: a linear colour as a CSS `rgb()` string.
- `parseCssColor(computed)`: a computed CSS colour to linear.
- `linearToOklab(c)`, `linearToOklch(c)`, `oklchToLinear(L, C, h)`: colour space conversions.
- `mixOklab(a, b, t)`: mix in OKLab, with chroma-reducing gamut clip.
- `rampAt(ramp, t)`: a ramp position (0 ground .. 1 ink) as a linear colour, exact on the five
  stops; the CPU side of the GLSL `ramp(t)` (between stops it may differ slightly: the GPU does not
  reduce chroma).
- `rampAway(ramp, t)`: the stop beside ramp position `t` that lies farther from it in OKLab (stop 1
  at 0): what a toned material's fine variation moves toward.
- `tintToward(c, target, amount)`: tint a computed colour toward a palette colour.
- `kelvinToLinear(k)`: the colour of light at `k` kelvin (798 to 25000), largest channel 1. Below
  1667 K it is Planck's law summed against the CIE 1931 observer: heat colour, from a dull red at
  798 K (the Draper point). It gives only the hue; a glow's brightness comes from its level.
- `xyzToLinear(c)`: CIE XYZ to linear sRGB, unclipped.
- `GLSL_OKLAB`: the OKLab functions as a GLSL chunk.

Page code may not read tokens or call these helpers (except `fromPage`): the `palette` check's
static rule. They are for the engine and the checks.

### Spectrum and pull

Light that physics colours, for a material that splits light into wavelengths (foil, thin film) or
glows with heat. The engine never invents a hue: a spectral colour reaches the page's palette only
through the pull, by a declared amount.

- `CIE_1931_2DEG`: the CIE 1931 2-degree colour-matching functions, 380 to 780 nm at 5 nm, as
  `[nm, x, y, z]` rows (CIE 018:2019 dataset, the data of CIE 015:2018).
- `wavelengthToLinear(nm)`: linear sRGB of a unit-power line at `nm`, unclipped (spectral colours
  lie outside sRGB, so a channel can be negative); black outside 380 to 780 nm.
- `spectrumLut()`: the 81 table wavelengths as linear RGB, a `Float32Array` of 243 floats.
- `blackbodyXyz(k)`: a blackbody's colour at `k` kelvin as XYZ with Y = 1.
- `pullToRamp(c, ramp, amount, target)`: mixes `c` in OKLab toward the ramp by `amount` 0..1 (0
  returns `c`). `target` `"nearest"` goes to the nearest ramp stop (keeps the palette's several
  colours); `"ground"` goes to the ground's hue at `c`'s own lightness (as `lights.key`'s `tint`).
- `GLSL_SPECTRUM`: the GPU side. `vec3 pk_spectrum(float nm)` (the table is baked into the chunk;
  nothing to bind) and `vec3 pk_pull(vec3 c, float amount, int target)` (target 1 ground, with
  the lightness held to 0..1; 0, or any other value, nearest), which reads the ramp uniforms the
  shade pass sets. Put it at the top of a material's
  `glsl`; an include guard keeps one copy when two slots carry it.

A page sets a material's pull amount and target, never calls these itself.

## Water GLSL

- `GLSL_WATER`: the water surface as a GLSL chunk; `fields.water` builds from it.
- `GLSL_WATER_RING`, then `GLSL_WATER_RAIN`: one ring's shape (`waterDrop`) and the rain that scatters it (`waterRain`), after
  `GLSL_WATER`.
- `GLSL_WATER_OPTICS`: the water's refraction and caustic optics as a GLSL chunk.

They are for a field or light of your own that must evaluate the water at a point.

- `WaterSample pkWater(vec2 q, float t, vec2 foot)` and `struct WaterSample { float h; vec2 slope; vec2 spread; }`:
  the one surface `materials.water` reads. `h` and `slope` in short-side units; `spread` the slope variance along x and y
  the footprint `foot` (`Surf.foot` under a camera, 0 else) does not hold. Two providers: `fields.water` (its formula,
  `waterAt`) and `fields.ocean` (its 64 analytic waves, each filtered by the footprint along its heading).

## Smaller exports

For a page that works out the same numbers as the shaders do, on the CPU. Each is exported from `paint-kit`.

- `accentStops(ground, ink, accents)`: which ramp stop (0..4) each accent fills, as `buildRamp` places them.
- `luminance(c)`: the Rec. 709 luminance of a linear colour, 0..1 for a colour in range.
- `lightOn(light)`: whether a light is on: its `level`, as drawn now, is not exactly 0. A light with no `level` is on.

Types that only name a part of another type:

- `AirOptions`: `PaintOptions.air`. `FieldReport`: one entry of `__paint.fields()`. `SurroundInfo`: a surround light's `id`
  and `props`, for `surroundAt` and `surroundOf`.
- `Tone` and `ArtistColours`: a colour of `ArtistSkyOptions`, and what `artistColours` gives. `StudioPanel` and `StudioRoom`: a
  panel of `StudioOptions`, and what `studioColours` gives.
- `WaterTouch`: `WaterOptions.touch`. `WeaveYarnName`: the names `WeaveOptions.yarn` takes. `WeaveYarn`: what a name stands
  for, its lengths in thread pitches.
- `CmfRow`: one row of `CIE_1931_2DEG`. `PullTarget`: `"nearest"` or `"ground"`, for `pullToRamp`.

## The debug hook: `window.__paint`

Installed by `paint`; the latest painter on a page owns it. The checks drive a page only through
this hook and the URL. A page without it can get no better than `partial`. Type: `PaintHook`.

- `ready`: false until the first frame is drawn.
- `setTime(t)`: freeze at t seconds; stateful fields replay from their seed.
- `setPointerPath(path | null)`: the path the eased pointer follows on a frozen page, in viewport
  fractions; null for the rest point.
- `setTilt([a, b] | null)`: hold the surface's tilt at `[a, b]` degrees (each -89 to 89, not held to `max`) at once,
  over the pointer, and redraw; null hands the tilt back to the eased pointer. Throws on a page with no `tilt` option.
  `tilt()`: the tilt as drawn now, `[0, 0]` on a page with no `tilt` option. `tiltOptions()`: the page's tilt option
  `{ max, drive }`, or null on a page with no `tilt` option.
- `up()`: the world's up as resolved (`PaintOptions.up`, unit length), a copy. The bounce law reads each face's n.up
  with it.
- `air()`: the air as resolved (`PaintOptions.air`): `{ density, metres }`, a copy, or null with no air. The haze law's
  (b) reads the share of light the air keeps at each pixel's distance with it.
- `unbounded()`: true when a field's shade chunk defines `PK_FIELD_UNBOUNDED` (a field that runs to the horizon past the sheet
  under a perspective camera); false in the fallback. The haze law reads past the sheet with it.
- `setAir(air)`: sets the air drawn, `{ density, metres }` (each finite, at least 0), or null for the page's own back.
  It changes the `uAir` uniform only, with no recompile, and redraws; it returns true. On a paint with no air (the haze
  is not compiled in) and in the fallback it returns false and changes nothing. `air()` keeps reading the page's own
  air. The haze law draws the page with density 0 (keep 1: the haze adds nothing) beside the page's air.
- `sky()`: the sky's resolved data (interface item 15, "Sky data for the grade"; type `SkyData`), a copy, plain
  numbers: `{ sun: { dir, colour } | null, zenith, horizon }` or null. `sun` is the first `lights.sun` that is on and
  above the horizon: `dir` its direction as drawn (unit, sheet frame), `colour` its colour as drawn (linear, kelvin
  tinted toward the palette, times its level); null when none is. `zenith` and `horizon` are the surround's two colours as
  drawn (linear, times its level), [0, 0, 0] with no sky; a `lights.studio` reports its walls' radiance as both (the
  room's even wall; its panels are not a two-colour sky). Null with no sun and no sky, and on the fallback. It follows
  `setLight`, `moveLight` and a palette change. In host mode it issues no GL. The disc's radiance is
  `SUN_DISC_GAIN x colour / max(dir z, 0.2)` (`lights.sun`).
- `camera()`: the camera as drawn now (`PaintOptions.camera` resolved, `{ kind: "ortho" }` by default), a copy.
  `setCamera(c | null)`: draw with camera `c` from now on and redraw. `null` always means the camera given to `paint`
  (`PaintOptions.camera`): it puts that one back, replacing a camera the page set later through `Painter.set` too
  (unlike `setLight(i, null)`, which then does nothing). It is checked as `paint` checks `PaintOptions.camera`
  (degenerate cameras, and the parts a perspective camera refuses); a refused call keeps the camera drawn. In host mode,
  where the host owns the camera (`HostDraw.camera`), `camera()` is `{ kind: "ortho" }` while no host camera is in force
  and throws while one is, and `setCamera` always throws.
- `setLight(i, props | null)`: change light i's props. `null` puts back the light the page declared at i, the one before
  the hook's first change, so a prop the page never declared (the sky's `fill`) goes too; nothing when the hook has not
  changed it, or the page has set its own lights since. `moveLight(i, 0 | 1)`: move it to a test position (a change
  `setLight(i, null)` takes back). The relight check's `restore` puts every light back this way after each law.
- `hold(on)`: while on, the page's own `Painter.set` does nothing, so a pointer handler or an easing loop cannot undo what
  the hook set; the hook's own setters still work. The laws hold the page for their whole read, and the harness keeps
  pointer events from the page too (`OpenOpts.hold`).
- `defer(on)`: while on, a change to a still page (frozen by `setTime` or `?t=`, or resting) draws no frame of its own;
  `flush()` draws the last state once. A check that sets three lights before it looks pays for one draw. The fields still
  step at once, and a read (`stats`, `linear`, `sheet`) gives the state as set. Off by default; turning it off draws what is
  undrawn. The harness turns it on where it holds the page, and its `shot()` flushes first; take no other screenshot of a
  held page without a `flush()`. Host mode has no frame of its own to put off, so both do nothing there.
- `closeUp({ width, height, x, y })`: the canvas shows the part at (x, y) of a picture `width` x `height`, all in whole CSS px, each
  pixel as a page of that size draws it there; `closeUp(null)`: the whole canvas again. `info()` then gives the picture's sheet size.
  Words printed by `fields.text` are the exception: they stay as the page laid them out, enlarged with the picture.
  It is how to look closely at a large picture: a browser gives a canvas at most about 33 million px (5760 x 5760) and
  stretches it over a bigger element, so a page opened at 8192 x 8192 shows another place at another scale. Only the part shown is
  drawn when every field can draw a part (`FieldRuntime.local`: `text`, and `shape` and the fields built on it, but for one with a
  `rest` and for `burn`), every material reads nearby (`Material.local`: `matte` and `paper`), no light has the `shadow` law
  and the camera is `ortho`; else the whole sheet is drawn. Do not read `sheet`, `sheetRegion` or `linear` under it; `exportMaps` throws.
  A host painter throws: its host decides where it draws.
- `setMaterial(i, props | null)`: replace material i by its `with` of the props in force with `props` laid over, and
  redraw; `parts()` still names its kit factory. `null` puts back the material the page declared at i (nothing when the
  hook has not changed it, or the page has set its own materials since). Throws on a material with no `with`.
  `setField(i, props | null)`: the same for field i; that field is made again (a fresh init) while the others keep their
  state, and a frozen page replays to its time. Throws on a field with no `with` (a page's own, or `fields.burn`). The
  relight check switches one term off with them and puts every part a law changed back after it.
- `setPalette(tokens)`: set custom properties on the root and re-read the palette. `tokens()`:
  the palette's token names (`{ ground, ink, accents, named? }`: `named` maps each key to its token name), or null.
- `setDetail(d)`. `detail()`: the detail dial as drawn now, 0 to 1 (`?detail=`, the page's `detail`, the
  default 0.5, or the last `setDetail`; 0 in the fallback). `setInk(on, source?)`: show or hide printed ink; with a source (`"text"` or
  `"picture"`) only that ink; anything else throws.
- `grain()`, `setGrain(g)`: read, or redraw with a different finish grain.
- `screen()`, `setScreen(on)`: whether the finish's halftone screen draws now, or show or hide it and redraw,
  keeping its options (nothing on a page without one). The detail check reads its shares with the screen off.
- `stats()`: `PaintStats` (in host mode, of the host's rect in display output: see host mode's frame read). It draws the
  frame and reads every pixel back for its percentiles. `info()`: the same numbers without the percentiles, with no draw and
  no read, also on a host painter with linear output; ask it for a size, a pixel ratio or a count.
  `sheet()`: a 64 x 64 `SheetSample`. `sheetRegion(x, y, w, h)`: a region
  in CSS px at the sheet's full resolution.
- `surroundProbe(dirs, normals)`, `waterProbe(points, t, foot)`: the probe pass (src/engine/probe.ts). A draw of
  the shade pass's own program text, main() swapped and built from the same defines (so a planted engine fault reaches it),
  that evaluates one engine function per input and reads float32 back. `surroundProbe` sends each unit direction through
  `pkSurround` and each unit normal through `pkSurroundFill`: `{ radiance, fill }` (1 to 2048 each, equal lengths), null
  with no surround light. `waterProbe` sends each sheet point through `pkWaterAt(q, t, F)`, `foot` = [F00, F01, F10, F11]
  in sheet units: `{ h, slope, spread, rest, foot }[]`, null with no `fields.ocean`; `spread` is the slope variance the
  footprint filter left out (x, y), `rest` the rest point and `foot` the footprint's square root of its area (`|det F|`),
  both in metres (`pkSeaP`, `pkSeaFoot`; the draw is two rows). It sets the time to `t`, draws the fields, probes, then
  puts the time back and redraws. `waterProbeRows(rows)` is many `waterProbe` calls in one: `rows` is a list of
  `{ points, t, foot }` (each as `waterProbe` takes its three arguments) and the result is one row list per entry, bit for
  bit what `waterProbe(points, t, foot)` gives (test/pages/water-probe-rows.test.ts holds this on bar 15). It takes at least one row (an empty list throws a RangeError) and checks every
  row before it draws, draws the fields once per run of consecutive rows at one time, probes each row, then puts the time
  back and redraws once, so a batch at one time costs one field draw and one redraw instead of one per row. The mirror and
  ocean laws read the sea through it. All three are null without float render targets and on the fallback. A law reads the engine through them, never a copy of it.
  The first probe of each kind compiles its own program, and `info().compiles` (`stats().compiles`) counts it.
  `surroundProbe` reads the surround's `pkSurround` only: no sun disc or glow (the probe's text has no PK_DOME).
- `linear(x, y, w, h)`: the linear read, `{ w, h, data: Float32Array }`. It draws the shade pass once in linear output
  into an RGBA16F target of its own and reads the region (CSS px of the canvas) back as float RGBA, rows top to bottom,
  at drawing-buffer resolution (at pixel ratio 1 a CSS px is a buffer px). The canvas and the next display frame stay
  as they were; the first read compiles the linear output's own program beside the display one (`stats().compiles`
  counts it). It is the only way a standalone page gives linear light; the canvas itself always shows the display
  output (it is 8-bit, so a linear write would clip at 1.0). In host mode with linear output into a float target it
  reads that target's rect instead (see host mode's frame read). Linear output is scene-linear light with no shoulder,
  grain, sRGB encode or dither, so light above 1.0 reads above 1.0. The halftone screen after light still runs (it is
  part of the lit picture), on the surface's own colour before the coverage multiply, so its paper is premultiplied
  with its dots. Its alpha is premultiplied coverage:
  - a surface: rgb is the lit (and screened) colour times the sheet's coverage, a is the coverage;
  - bare ground (coverage 0): rgb 0 and a 0, transparent; the page's ground colour is not painted;
  - light added over bare ground (`Light.emits`: an ember's specks) adds to rgb and leaves a alone; over the uncovered
    share it is not screened, so bare ground under an ember shows its light and no screen paper;
  - the visible sky (a ray that misses the plane under a perspective camera, with `lights.sky` on) is opaque: rgb is the
    sky's radiance along the ray and a is 1;
  - a ground shadow (`shadow.ground`) is black at the share of light it takes: a gains
    (1 - coverage) * (1 - kept / whole), rgb gains nothing;
  - with `air` under a perspective camera, a pixel whose ray meets the plane takes the haze last, as an "over" layer:
    rgb becomes keep * rgb + (1 - keep) * L and a becomes keep * a + (1 - keep), so bare ground reads a = 1 - keep
    and the scene laid behind it is hazed ("The haze" above).
  Laid over the ground with premultiplied over (rgb + (1 - a) * ground), the linear frame gives the display frame's
  colour before its finish everywhere on a page with no halftone screen. On a screened page it does so only where
  coverage is 1: the display screens the colour already mixed with the page's ground, so at a coverage edge, on bare
  ground and under emitted light there it prints dots the linear frame does not hold.
  With no float render targets (`?nofloat=1`, the 2D fallback) it throws
  `paint-kit: the linear read needs float render targets`; if its RGBA16F target is not framebuffer-complete it throws
  `paint-kit: the linear read's float render target is incomplete` (with the GL status), rather than return zeros. A value that is not a number is given as it is, standalone; in a host's own picture it is no light. The harness's `PageHandle.linear` calls it.
- `laws()`: the laws the page declares. `lights()`: id, laws and props of each light as declared
  now, and `region` (`{ at, radius }` at the paint's current time) for a light that has one
  (`lights.ember`), and `surround: true` on the surround (`lights.sky`), and `dome: true` on a light that emits into the dome (`lights.sun`), and `inAir: true` on a light that puts light into the air (`lights.lamp` with `scatter`). `materials()`: id and laws of each material, by slot, and `colourLed` (the reason) on a colour-led material, and `transmit: true` on a material that passes light from behind (`materials.glass`, `materials.paper` with `transmit`), and `absorb: true` on water that absorbs with depth (`materials.water` with `absorb`), and `soft: true` on water with a soft mirror (`materials.water` with `soft`; the `mirror` law does not read it), and `rough` and `aniso`, the highlight's lobe as drawn (specLobe's roughness and anisotropy), on a material that sets them (`materials.sheen`, `foil`, `film`; the `reflect` law orders slots by `rough`).
- `parts()`: `PageParts`, where each part came from: `{ fields, materials, lights }`, each a list of `{ id, from }`
  (materials also carry `laws`). `from` names the kit factory that made the part (`"materials.paper"`), or is null for
  a custom part: one the page wrote, or a kit part spread into a new object. A field's `id` is its kind. The gate's
  first line, `note    parts: ...`, prints it.
- `fields()`: the page's fields in the order declared, plain data, at the paint's current time. A `fields.water` gives
  `{ kind: "water", floor, ior, metres, depths }`: `floor` the floor's depth now (short-side units), `metres` null when
  the page declares none, and `depths` the depth (short-side units) of what the eye meets straight down, the lifted
  layer where it covers (green 0.5 or more) and lies above the floor, else the floor less its rise, at the `sheet()`
  grid's 64 x 64 points in the same order (row by row from the bottom). A `fields.text` gives `{ kind: "ink", selector }`,
  where it looks for its words. Every other field gives `{ kind }`, `fields.ocean` with its options. Without
  WebGL2 `depths` is empty.
- `motion()`: `Motion`.
- `Motion`: `"live" | "still" | "paused"`: whether the loop runs, rests under reduced motion, or
  is paused (hidden tab or frozen).

## Views in `bar.json`

A view is a named page query with its own laws, for a page that is one thing under one query and another under a
second (bar 01's day mode swaps its lamp for a key). `bar.json`'s `views` is a list of `{ name, query, laws }`:
`name` is letters, digits and `-`, unique, and never `"default"`; `query` follows the top-level `query`'s rule
(`a=1&b=2`, no `seed`, `t` or `detail`); `laws` holds at least one law. A bar always has the default view,
`{ name: "default", query: <the top-level query>, laws: <the top-level laws> }`. A view's query replaces the default's,
it does not add to it.

The gate runs `relight`, `text-contrast` and `banding-grain` once per view at each seed (`CheckEntry.perView`); every
other check runs on the default view. `relight` reads the view's own laws (`Target.view.laws`), plus the laws each
light and material on the page declares. A result line names a view that is not the default (`relight[day]: ...`),
and its measured keys gain `@<view>` (`relief.diff.light@day`). Narrow a run with `gate <bar> --views day`
(`"default"` names the default view; an unknown name is a usage error), `--schemes light` and `--laws relief,falloff`
(both narrow `relight` and `detail` only); the verdict names each narrowing, so a slice never reads as the whole gate. `sheet <bar>
--out <png> --view day` draws the sheet with that view's query. `test/pages/views` is the lab page.

## Gate options and `kitOnly`

`gate` takes `GateOpts` (`src/checks/gate.ts`), and the CLI flags set the same fields: `seeds` (`--seeds`), `checks`
(`--checks`), `views` (`--views`), `schemes` (`--schemes`) and `laws` (`--laws`). The last three come from `CheckOpts`.
An unknown seed, check or view name is a usage error, and a narrowed run names its narrowing in the verdict.

A result's `line` is for people. A script or a test reads `CheckResult.laws` (`src/checks/types.ts` `LawOutcome`): one entry per
law, scheme, seed and view, with its `status` and its `parts` (`tag`, `status`, `text`, and `limits`, the names in
`thresholds.json` the part is judged by). `test/verdict.ts` holds the tests' readers of it, and `expectStatuses`, which
builds a whole gate's expected statuses from the gate's own check list. A law with parts builds its verdict with
`lawVerdict` (`src/checks/laws/ctx.ts`).

### What a pass has measured

A pass always stands on numbers. A check or a law whose lines all hold is held back to `partial`, naming the reading, when
(`src/checks/measured.ts`):

- a number it read is not finite (a comparison with NaN is false, and Infinity is over every minimum, so it would look like "nothing wrong");
- a count of what it read (`px`, `n`, `pairs` and the like) is 0, a list it judges is empty, or a set of pixels a law
  judges alone is under `MIN_SET_PX` (`src/checks/laws/ctx.ts`);
- it hands back no numbers at all.

A reading that is honestly empty or without a number on some pages is named where the law hands its reading over (the
`answers` argument), so it is a choice someone made and can be read. `lawVerdict` takes the reading, so a new law does not
compile without one. A gate in which every check was skipped ends in `nothing measured`, not `passed`, and `gate --all`
that finds no page exits 1. `test/unit/unmeasured-sweep.test.ts` plants a NaN, an Infinity, a 0 and an empty list in the reading of every
law; a new law gets a row there.

The `render` check asks what no law can (`src/checks/drawn.ts`). At each time it reads (`alive`'s, and `settle` when set), and once in each other view of `bar.json` and in the dark scheme:

- a material that covers no texel of the sheet, or a `fields.text` that finds no words or prints none of them, at none of them is `partial`: it may
  come at another time, but nothing about it is measured. Take the part out, or fix the slot or the selector;
- a pixel of the linear frame or a texel of the sheet that is not a finite number fails. The display turns such a value into
  black or white, so no other check can see it. Look for the root or the power of a number below 0, or a division by 0.
  Known limit: a material whose own normal (`m.n`) is not a number reads as unlit, black but finite, since every light cuts its
  angle at 0. A host page's `linear` cuts it too, so there this reading sees the sheet's values alone. A light over 65504, the most
  a half float holds, is bright and not broken: it reads as 65504 and passes.

The `detail` check follows the same rule at detail 0: when relight passes at the page's own detail and is partial at detail
0, `detail` is partial.

### GPU preview: `--gl metal` and `PK_GL=metal`

`paint-kit gate` and `paint-kit sheet` take `--gl metal` (or the environment variable `PK_GL=metal`, for scripts; the flag wins).
Chromium then launches with `--use-gl=angle --use-angle=metal --ignore-gpu-blocklist --enable-webgl`, on the machine's GPU,
in place of the SwiftShader flags (`GL_FLAGS` in `src/checks/harness.ts`). A sea page draws about an order of magnitude faster
(the footprint law on bar 15 is the case it was made for). The default is unchanged: no flag, no variable, SwiftShader, with the same
arguments byte for byte (`launchArgs`, pinned by `test/unit/gl-preview.test.ts`). The browser cache is keyed on the GL mode.
`--gl` takes `swiftshader` or `metal`; any other name exits 2.

A GPU draws different pixels from SwiftShader, and every threshold in `src/checks/thresholds.json` was measured on SwiftShader, so a
run on the GPU is a **preview** and can never count as a pass. `gate` in preview mode prints
`preview: metal GL, thresholds were measured on SwiftShader; this is not a pass` as its first line (`GateResult.lines[0]`), ends with the
verdict word `preview` in place of `passed`, `partial` or `failed: n` (a part run adds `, as a part: <what it ran>`; `GateResult.verdict` is
`"preview"`), and exits 2 even when every check line reads `pass`, so no script or CI step can read it as a pass. Use it to find a fault
fast, then run the same part again without the flag for the verdict. `sheet --gl metal` prints the same first line and writes the
picture; it has no verdict, and its pixels are the GPU's. `export` ignores `PK_GL`: a swatch's pictures always come from SwiftShader.

`pnpm test:chip` is a short run of the kit's own pages on the GPU (a Mac only: about a minute on an M2 Max), for faults that SwiftShader cannot
show. It draws the sea, water, glass and a page of every material and counts broken pixels (a surface with a
colour channel at exactly 0, or one that is no number: the black specks of 0.2.0's sea; on foil and burning paper, whose sound pixels can
hold a 0, only a pixel with no light at all), then runs a few page tests with SwiftShader's own limits. It is a preview
too: it exits 1 when it finds something and 2 when it finds nothing, never 0, and `pnpm test:pages` stays the pass. `test/chip/list.ts`
names its tests, and the 26 tests that must stay on SwiftShader with the reason for each group.

`bar.json` may set `kitOnly: true` (a boolean). The `parts` check, the tenth (the eleventh is `export`, for swatches), then runs: it reads `__paint.parts()`
once per seed and fails when any field, material or light is custom, naming each. It is partial when the page's engine
cannot report its parts, and when the page has none. A page without `kitOnly` skips it.

## `paint-kit export`

`paint-kit export <swatch-folder> --out <folder> [--size n] [--seed n]` writes a swatch (a folder with a `swatch.json`) as an
unlit picture set that three.js lights itself: `<name>_color.jpg` (sRGB, JPEG quality 0.92), `<name>_normal.png` (xyz in
0..1, +Y up), `<name>_rough.png` (roughness in every colour channel, on the kit's own scale; three.js reads green and squares it, so its highlight is not as wide as the kit's: on paper, glass and foil the two agree near 0.4, below it three.js draws a narrower highlight and above it a wider one, and on `sheen` always a narrower one) and `<name>.json`, which holds
only `name`, `metres` (the real length of the tile's short side), `repeat`, `seed`, `size` (the short side in px), `aspect` (the long side over the short side; 1 for a square tile) and `kit` (the kit's version).
The colour picture is a JPEG unless the swatch declares otherwise: `swatch.json` `export: { colorFormat: "png", colorFormatReason: "<why>" }`
(the decision "PNG colour picture only for a non-repeating sheet with text": JPEG blurs hairline strokes of 1 to 2 px) writes a lossless
`<name>_color.png` instead, and the sidecar then also holds `color: "png"` (a JPEG swatch's sidecar has no `color`, so a loader reads
`<name>_color.png` when `color` is `"png"` and `<name>_color.jpg` otherwise). It is refused, naming the field, on a swatch whose tile repeats
(`COLOR_PNG_REPEATS`) and with a blank or missing reason (`COLOR_PNG_NO_REASON`); `colorFormat` takes only `"jpeg"` or `"png"`. A JPEG colour picture may
take a higher quality for one swatch: `export: { colorQuality, colorQualityReason }` (the coordinator's decision for the yarn-dyed plaid, 2026-12-05:
no global quality change and no PNG for a repeating tile). `colorQuality` must be over 0.92 and at most 1.0 (`COLOR_QUALITY_RANGE`), needs a reason
naming the export check readings that need it (`COLOR_QUALITY_NO_REASON`), and is refused with a PNG colour picture (`COLOR_QUALITY_PNG`). The sidecar
does not change. `swatches/wool_plaid` sets 1.0; its copy without it, `test/faults/export-wool_plaid-jpeg-default`, fails the export check. The export
check relights from the colour file the export wrote. Pictures are
written top row first, so a picture's top is the sheet's top. The swatch's `view` aspect decides the pictures' aspect (spec section 7: a swatch frames its whole sheet at the sheet's aspect): `--size` is the short side in px, a whole number from 64 to 4096 (default 1024; a
bad one exits 2, naming the range), and the long side is `round(size x aspect)`, at most 8192, in the view's orientation (a tall view gives tall pictures; `exportDims`). A swatch with `repeat: true` must have a square view (`swatch.json` refuses otherwise); a tile that repeats is square.
`--seed` defaults to the swatch's first. The page opens in the light scheme and the
pictures are encoded in the page, so one machine writes the same bytes every run. A material the export cannot carry, or a
field that does not tile, exits 1 with the engine's message (`__paint.exportMaps(width, height?, { shift }?)`: one number is a square, and a picture that repeats must be square, `EXPORT_NOT_SQUARE`).

### The `export` check

`gate <swatch> --checks export` runs the eleventh check, on a swatch only (`applies`: a folder with `swatch.json`; any other page prints
`skip`; a control skips it). Per seed it reads the live swatch in the light scheme with `__paint.setReduced(true)` (wrap, anisotropy,
transmission and mirror off, the highlight at 0.04: what three.js's standard material can show) at the key's two test positions, closes
that page, then exports the set (pictures as large as the view, at most 1024 px on the short side as `--size` counts it, at the view's aspect) into a scratch folder under `out/` and draws it with
`materials.picture` on `src/checks/export-relit.html`, which takes the swatch's lights, palette tokens, detail and seed. Measured keys:

| key | what it is | threshold |
|---|---|---|
| `meanDE` | mean per-pixel OKLab distance x 100, relit against live, the worse key position | `export.meanDE` |
| `worstTenthDE` | mean of the worst tenth of those distances, the worse position | `export.worstTenthDE` |
| `keyDrift` | largest 8-bit channel difference between the colour pictures exported at the key's two test positions (written JPEG, decoded) | `export.keyDrift` |
| `seam.color`, `.normal`, `.rough` | per picture, the largest mean of |picture drawn with its domain shifted by half a tile - picture rolled by half a tile| along one column or row, in 8-bit levels summed over R, G, B (below) | `export.seam.color`, `.normal`, `.rough` |

The seam reading reads periodicity directly, not a jump against a neighbour, so it does not depend on the material's contrast. `__paint.exportMaps(size, size, { shift: 0.5 })` draws the
swatch with every tiling field's domain moved by half a tile in x and y (`FieldContext.tileShift`, added to `uv` in one place: `fields.shape`'s main). For a field that repeats exactly
that picture is the first picture rolled by half a tile in both axes. Per picture the reading is the largest mean of |shifted - rolled| along any single column or row, on the raw floats
before any 8-bit encoding, in 8-bit levels summed over R, G, B (the colour in sRGB, the normal as `n * 0.5 + 0.5`, roughness in three channels). A tiling picture reads about 0 at any contrast
(the shade pass's own non-tiling fine colour variation adds about 2 levels to a matte colour picture at detail 0.6); a field that does not tile (a ring count that is not whole) lights part of
the picture, and a fault at one edge lights its line. The line names the picture, the axis and the column or row. One limit per picture (`export.seam.<picture>`), set by max(2 x the largest
honest reading over `swatches/00-plain` and `swatches/wood` at seeds 1-3, 1 level) rounded up to 0.5. A swatch may set its own in `swatch.json` `thresholds` with a measured value and a reason.

The check also runs the `relight` relief law on the relit page (a flat sheet, so it reads the picture's own slope, `relight.minPictureSlope`).
On a plain-paint swatch that slope floor is skipped, with the reason on the line ("Plain paint" under Materials).

What the relit page assumes, and what the check does when the swatch breaks it:
- **Camera.** The default ortho camera (`__paint.camera()` is `{ kind: "ortho" }`), which frames one tile. Any other camera makes the check PARTIAL, with a line naming it.
- **Lights.** Each light is rebuilt as `lights[id](props)` from `__paint.lights()`, so it must be a kit `key`, `lamp`, `glow`, `sky`, `sun`, `studio`, `ambient` or
  `artistSky` with plain-data props (numbers, strings, booleans, arrays, plain objects). Anything else makes the check PARTIAL. A per-frame prop is read at the check's time (t = 2).
- **Palette.** The live page's resolved token values are set on the relit page, so the ground and tokens match. The palette must list its tokens (`fromPage`).
- **Detail.** The same `detail` (the swatch's) goes to the live page, the export page and the relit page; `paint-kit export` passes the swatch's detail too.
- **Reduced model on both sides.** The live swatch is drawn with `__paint.setReduced(true)` and the relit page calls it too, so both use one shading variant.
- **Size and border.** The pictures are the view's own width x height, up to 1024 px on the short side (`CHECK_MAX_SIZE`, counted as
  `--size` is; a 1024 x 1325 letter is read 1:1 with the pictures that ship), so the compare is 1:1 (a live pixel sits on a texel centre; no half-texel blend at the tile
  edge). A view with a short side over 1024 px is compared against pictures smaller than the frame: the relit page then resamples them, a border of `ceil(long side of the view / long side of the pictures)` frame px is left
  out of the compare, and the thresholds (measured only at 1:1, at 640 px) are not validated there. The line names the border.

## Lab pages, not gated

`test/pages/` holds one-rule sample pages. Each shows one rule. None is a bar, and `gate` does not run them: only vitest
files under `test/pages/` open them. Read one to see a rule at work. Do not copy one as a page.

- `blend.html`: the sheet's blend rule, with known values in each quadrant (height adds, coverage multiplies, ink takes
  the max, slot and direction overwrite).
- `rest-order.html`: slot and direction go to the last writer in field order, whether or not that writer also writes
  `rest`. `?order=RD` or `?order=DR` sets the order.
- `islands.html`: a grid of glossy discs with bare ground between them, so the page ground stays unlit where coverage
  is 0 and the highlight law must read the discs.
- `carry.html`: a surface moved by a known offset carries its fine texture with it (`rest` writers; `?mat=` picks paper,
  matte, denim or sheen).
- `ink-cases.html`: edge cases for `fields.text`: author colours, capitalised and uppercased text, and a
  `data-paint-ink` element the field's selector does not match.
- `lights-overhead.html`: a lamp straight above its aim, the geometry for the falloff law's widened fit.
