// The planted faults: engine mistakes a page under test/faults asks for by name (`globalThis.__PAINT_TEST_FAULT`), so a
// check can be shown to catch each. A page that names none draws with none of them.
import type { Uniforms } from "./types.ts";

/**
 * The test seam's planted faults. Each switches off exactly the one behaviour it names, so a check can be
 * shown to fail: `nofinish` the finish (grain, shoulder, dither), `nopalette` following the page's tokens,
 * `runs-hidden` the pause while hidden, `dpr3` the pixel-ratio cap, `nofallback` the fallback, and
 * `ignores-reduced` the stop under reduced motion, `detail-dead` the detail dial (fields and shade keep the
 * detail the page's code declares; `?detail=` and `setDetail` reach nothing), and `spec-fixed-light` the key's
 * highlight following the key (its specular lobe uses the key's declared direction, test position 0, not its
 * moved one; its diffuse light still moves); `stale-picture` switches off the fields' palette hook (a palette change only
 * re-shades: the halftone's function source is not called again, so its picture keeps the old tokens' tone);
 * `stateless-settle-ignored` reads settle times from stateful fields only, so a stateless timeline field's settle
 * time is dropped and reduced motion rests on its first live frame; `settle-tick-off` puts the settle time one tick
 * early, reported and rested on alike (an engine whose settle drifts while agreeing with itself);
 * `static-caustics` makes `lights.throughWater` draw a caustic baked once: read at t = 0 and laid at each pixel's own
 * point, not at the floor point seen through the water (an overlay), while the surface, its refraction of the
 * floor and its glints still move; `layer-at-floor` reads the water field's lifted layer at the floor's full depth,
 * not its own (the floor less its rise), so its outline ripples as the floor would ripple it; `picture-on-active-unit` uploads a material's picture on the active texture
 * unit (the sheet's) instead of its own, so the first draw after a new material object reads the picture as the
 * sheet and every later draw is right (the frame a reduced-motion user rests on is wrong); `rest-ignored` makes every
 * reader of the rest image (carried fields, the materials' texture) read the screen position while rest writers
 * still write, so a moved surface slides under a texture pinned to the screen; `rest-ignored-<material>` (paper,
 * matte, denim, sheen) does that for the one material's texture only (it reads `s.q` for `s.rest`), while the
 * carried fields and every other material still read the rest position; `detail-tone-shift` restores the matte and
 * paper materials' old dial-driven colour variation, which was not zero-mean (matte mixed toward ramp stop 1 by
 * `detail * 0.1 * v` with v in 0..1, paper by `detail * (0.05 + 0.04 * f0)`), so raising the dial moved the page's mean
 * tone as well as its fine structure (Phase 2 Task 2c); `tone-read-once` resolves the materials against the ramp
 * (their `resolve`: the engine materials' `tone`) once, when they are first drawn, and never again when the ramp
 * rebuilds, so after a palette change every material keeps the colour its tone had under the old tokens while the
 * lights, the ink and the bare ground follow the new ones (Phase 2 Task 6). The shadow faults (Phase 2 Task 7), each on
 * the light that casts: `shadow-baked` casts the shadow from the light's declared place (its test position 0) and
 * holds it there, as a shadow painted into the colour would stay, while the light's own shading still moves;
 * `shadow-same-side` runs the shadow march away from the light (the offset's sign flipped), so the shadow falls on
 * the light's side; `shadow-spec-only` lets the shadow attenuate only the light's highlight, not its diffuse light;
 * `shadow-reads-ink` makes the march read the sheet's ink channel as height, so printed text casts a shadow;
 * `shadow-ground-leak` darkens the bare ground (coverage 0) by the shadow with `shadow.ground` off, so a card on
 * the bare ground casts a shadow the page never asked for.
 * `halftone-lit-fixed` (Phase 2 Task 8) sizes the halftone screen's dots (`finish.halftone`) from the colour before
 * light (the unlit albedo on its ground) while they still print the lit colour, so the dots keep their size whatever
 * the light does: a screen before light dressed as one after it.
 * The tilt faults (Phase 2 Task 11; Task 16): `tilt-surface-fixed` keeps the shade pass's surface unturned (its tilt
 * the identity) on a page that tilts, while `tilt()` still reports the tilt, so the surface never looks turned;
 * `tilt-leave-snaps` puts the tilt at rest the moment the pointer leaves the canvas, instead of easing it there.
 * The iridescence faults (Phase 2 Task 14), each in the foil's grating (glsl/grating.ts, materials/foil.ts):
 * `iridescence-clock` cycles each band's wavelength on the paint clock, a Polychrome-style hue cycle on time;
 * `iridescence-pointer-x` replaces the grating's colour with a rainbow keyed to the engine pointer's x and the pixel's
 * place across the canvas, with no light direction, view or groove in it; `iridescence-no-groove` runs every groove up
 * the sheet whatever the direction image says, so the foil's colour ignores the groove direction;
 * `iridescence-white` flattens each grating band to its own luminance with the same lobe: a groove-aware white
 * highlight, as a metal brushed along the grooves gives, with no colour from the grating; `iridescence-flat-normal`
 * takes the grooves' frame (and so the grating's u) from the flat sheet, ignoring the surface normal;
 * `iridescence-place-hue` adds to each band's centre wavelength an offset that ramps with the pixel's x across the
 * canvas (glsl/grating.ts PLACE_HUE_SLOPE), so foil of one groove and u shows another colour at another place.
 * The film faults (Phase 2 Task 18), in the film's lobe (glsl/film.ts) and its material (materials/film.ts):
 * `film-place-hue` adds to the OPD an offset that ramps with the pixel's x (glsl/film.ts);
 * `film-clock` cycles the OPD on the paint clock, 120 nm a second; `film-no-thickness` sets the thickness to the range's
 * middle and ignores `param`; `film-no-angle` takes no angle, so the colour comes from `param` alone;
 * `film-view-normal` reads n.v in place of v.h.
 * The sky faults (Phase 4 Task 6), on `lights.sky` (lights/sky.ts): `fill-grey` gives the sky's two colours the first
 * key's or lamp's hue at their own luminance (a TypeScript branch on the resolved uniforms, `fillGreyUniforms`), so the
 * fill is the key's light made dimmer; `fill-painted` replaces the sky's fill with a grey light that ignores its `fill`
 * prop and multiplies the sky's colour into every pixel whose light is under twice that fill, a blue wash painted into
 * the dark pixels that stays with the sky off;
 * `fill-shadowed` lets the casting light's shadow multiply the sky's fill too, so the shadow is lit by nothing (the sky
 * must follow the caster in the light list); `fill-gobo-shadowed` lets a key's gobo multiply the sky's fill too, so the
 * gobo's shadow is lit by nothing (the sky must follow the key); `fill-stale-palette` resolves every surround's colours against the palette
 * the paint first read, so a palette change (setPalette, the page's tokens) leaves the sky's colours as they were while
 * everything else follows. `surround-part-stale` (owner item 2, the mirror law's (c) near miss) resolves every surround's
 * colours as a linear mix, PART_STALE of them against that first palette and the rest against the palette now, so a palette
 * change moves the sky, and its reflection, only a third of the way.
 * The bounce faults (Phase 4 Task 7), in the bounce's GLSL (`pkBounce`, shade.ts): `bounce-constant` drops the key's
 * colour, its level with it, from the term, so a warm ground-coloured light stays with the key off; `bounce-white` drops
 * the ground's colour, so the bounce is pale light in the key's colour whatever the ground token; `bounce-even` gives
 * every face half the bounce, so a face along up gets as much as a face turned from it; `bounce-shadowed` lets a casting
 * key's visibility multiply its bounce too (shade.ts `shadeSource`), so the bounce goes dark in the key's own shadow.
 * The gobo faults (Phase 4 Task 8): `gobo-on-albedo` multiplies the surface's albedo by the key's gobo (shade.ts
 * `shadeSource`) where it should mask the key's own light (lights/basic.ts `KEY_GOBO_MASK`), so the pattern darkens the
 * fill too and stays with the key off; `gobo-fixed` reads the pattern at the sheet point itself (glsl/gobo.ts `pkGobo`),
 * so it does not slide when the key moves; `gobo-tilt-slide` adds the plane offset after the window's tilt, in its
 * turned frame (glsl/gobo.ts `pkGobo`), so the slide turns with the tilt.
 * The back-light faults (Phase 4 Task 9, materials/paper.ts `TRANSMIT_TAIL`): `backlight-through-ink` passes the light
 * from behind through printed ink as through bare paper (no 1 - ink); `backlight-painted` adds the paper's share of
 * the light from behind to its colour (a glow baked in) and passes none from behind, so the gain follows the front
 * lights and not the light behind. `backlight-untoned` passes the share without the paper's colour (the light comes
 * through untoned). `backlight-ground-spill` (shade.ts) lets the light behind reach the bare ground (coverage 0) and
 * adds it there.
 * The absorption faults (Phase 4 Task 10): `absorb-flat-tint` gives every point one path through the water, the plain
 * floor's down and back (fields/water.ts `waterPathMetres`), so one tint at every depth; `absorb-grey` gives every
 * channel the mean coefficient (glsl/absorb.ts `pkAbsorb`), so equal loss per channel.
 * The mirror faults (Phase 4 Task 11): `fresnel-constant` fixes the surround's reflection share at 0.5 at every angle
 * (lights/sky.ts); `fresnel-albedo` paints the sky in the mirror direction into the surface's colour by Schlick's
 * curve (shade.ts, after the tilt), so it stays with the sky's mirror at 0. `fresnel-f0-fixed` gives the water its
 * head-on reflectance from a fixed index, 1.5, not the field's (materials/water.ts); `fresnel-exponent` runs the
 * surround's Schlick curve with exponent 3, not 5 (lights/sky.ts). Both are near misses the mirror law's (a) must catch.
 * The host-mode faults (Phase 4 Task 17), each a TypeScript branch in this file: `host-own-loop` starts a frame loop
 * (`createLoop`, so `requestAnimationFrame`) in host mode, drawing on its own clock; `host-capped-step` runs a forward
 * host draw as a live frame does, at most MAX_CATCHUP ticks of a stateful field, not every tick; `host-ignores-rect`
 * keeps the shade draw's viewport at (0, 0) with no scissor (shade.ts `createShade`'s `rectFault`); `host-frag-at-window` leaves
 * `uOrigin` at (0, 0), so pixel positions count from the target's corner, not the rect's. `host-leaves-blend` (Task 18)
 * puts back every saved GL state but the blend switch after a host-mode call (gl-state.ts `restoreState`);
 * `host-linear-unblended` draws linear output into the host's framebuffer with the baseline's blending off, so the
 * draw replaces the host's view instead of laying its premultiplied light over it. `host-text-at-window` (Task 19) lays
 * `fields.text`'s ink out from the window's box (0, 0, innerWidth, innerHeight), not the host's surface box.
 * `host-prepare-waits` has `prepare` build its programs on the page alone, which waits for each one.
 * The quality fault (Phase 4 Task 20): `quality-flattens-relief` scales the water's swell steepness (macro relief) by the
 * host's quality in the shade pass (glsl/water.ts GLSL_WATER, inside its PK_QUALITY block), where quality should spend on fine structure only.
 * The reflect faults (Phase 4 Task 32), each in the roughness blur (lights/surround.ts `pkSurroundBlur`, PK_SURROUND_BLUR
 * only): `reflect-painted` adds the blurred reflection to the surface's colour after the tilt (shade.ts), so it stays
 * with the surround's mirror at 0 (the reflect law's (c)); `reflect-fixed` reads the untilted normal, so the reflection
 * holds still as the card tips ((a)); `reflect-half-tilt` reads a normal turned half as far as the tilt, so the reflection moves the right way by about half ((a), on the shift limit); `reflect-with-tilt` flips the blurred ray's sideways part (its mirror ray and both
 * spreads), so the reflection slides with the tilt, not against it ((a), on direction); `reflect-unkept` drops the closed
 * blur's Gaussian normalisation, scaling the read by the lobe's slope area 2 pi sigma1 sigma2, so the summed light grows
 * with the roughness ((d)).
 * The camera faults (Phase 4 Task 22), each inside the shade pass's PK_CAMERA blocks (shade.ts main()): `camera-view-fixed`
 * keeps `s.view` at +z under a perspective camera; `camera-no-plane` keeps the sheet point under the pixel (the screen
 * uv) where the ray should meet the plane.
 * The visible sky's fault (Phase 4 Task 24): `sky-albedo` draws the sky, where a ray misses the plane, as a surface colour
 * lit by the ambient light alone (lights/sky.ts `pkSkyAmbient`, shade.ts main()'s PK_SKY_SEEN block), the blind page's
 * construction, so the visible sky follows the ambient's level. `sky-fill-unscaled` divides the sky's fill by its
 * zenith's luminance (lights/sky.ts `light_$`), so the fill keeps one size whatever the sky's level (the sky law's (a)).
 * `sky-fill-halved` (Phase 4 Task 0) halves the sky's gather inside `pkSurroundFill` itself (lights/sky.ts), the one function
 * the probe pass (probe.ts) reads; it proves a planted engine fault reaches the probe, which `sky-fill-unscaled` cannot (that
 * one sits in `light_$`, which the probe does not call).
 * `sky-mirror-unscaled` (Phase 4 Task 2b, lights/artist-sky.ts `pkSurroundAt`) reads the sky the water mirrors at level 1, so
 * the reflection ignores the sky's level (the sky law's (a) on the pool patch).
 * The conserve law's faults (Phase 4 Task 3, lights/artist-sky.ts `pkSurround`, under `below: "bounce"` only): `conserve-clamp`
 * reads the sky at the fixed elevation 0.004 at full radiance (the experiment's clamp) in place of the mirrored sky times
 * Fresnel; `conserve-zero` gives 0 below the horizon (the default, forced while the light says bounce); `conserve-mirror-one`
 * sets Fresnel to 1, so the sea mirrors all of the sky; `conserve-fill-double` counts the fill's gather twice (`pkSurroundFill`).
 * The sun's faults (Phase 4 Task 25, lights/sun.ts): `sun-fixed` draws the disc and the glow at the declared direction;
 * `sun-sheet-fixed` lights the sheet (diffuse, highlight, shadow march, bounce) from the declared direction while the
 * disc and the glow move (the relief law); `sun-in-sky` puts the sun's light in the visible sky outside its cap (the
 * sky law's (a)).
 * The sea glint's fault (Phase 4 Task 6, materials/water.ts `glint`): `sea-glint-fixed` makes the sea's lobe (glsl/ocean.ts
 * `pkSeaGlint`, and only it: a page without `glint` is untouched) read the first light's declared direction, baked into
 * the source by shadeSource, so the glint stays when the sun moves while the sun's disc, glow and diffuse follow (the sky
 * law's part (c)).
 * The glint masks' fault (Phase 4 Task 6b, glsl/ocean.ts): `sea-mask-pixel` takes the glint's Smith masks about the pixel's
 * own slope and spread, not the sea's whole slope variance, so they change with the footprint (the footprint law's (b)).
 * The sea's Fresnel fault (Phase 4 Task 2d, lights/surround.ts `pkSurroundSpread`): `sea-fresnel-flat` takes Schlick's
 * reflectance from the plane's normal (the view's cosine to +z) and not from each wave's facet, so the sea mirrors by the
 * flat-water curve under its waves (the mirror law's (a) on a sea).
 * The haze's faults (Phase 4 Task 26, glsl/air.ts `pkHaze`): `fog-constant-grey` adds a fixed grey (the ground's
 * luminance) in place of the sky's light toward the horizon, so the haze does not follow the sky's tokens and adds light
 * with the sky off (the haze law's (b)); `haze-screen-gradient` reads the distance through the camera kept at paint (and
 * at a page's own set), not the camera in force, so under that camera it is the honest haze and after the hook's
 * setCamera it stays where it was on the screen (the haze law's (c) alone); `haze-screen-row` reads the share kept from
 * the pixel's screen row, so it stays with the screen and its fit against the row holds (the haze law's (c), its row
 * half; (a) fails too).
 * The halo's faults (Phase 4 Task 27, lights/lamp.ts `halo_$`): `halo-fixed` draws the halo round the declared bulb, so
 * it does not move with the lamp (the halo law's (a)); `scatter-march-no-jitter` gathers the halo's light by an eight-step
 * march at fixed midpoints in place of the closed form, the teardown's banding march (the halo law's (d)).
 * The footprint's faults (Phase 4 Task 28, under PK_CAMERA only): `footprint-none` draws every feature at every distance
 * (glsl/footprint.ts `pkDrawn` returns 1), so far waves alias (the footprint law's (a)); `footprint-dropped` filters the
 * waves but drops their slope spread (glsl/water.ts `waterUndrawn`), so far water is a flat mirror (the law's (b));
 * `footprint-unfiltered` reads the sheet at level 0 under the perspective camera (glsl/sample.ts `pkSheetRead`), as if it
 * had no mips, so far baked detail aliases (the law's (a), on test/pages/footprint-cloth).
 * `ocean-wind-ignored` (glsl/ocean.ts): the sea is the 10 m/s one in any wind, as it was until the wind's speed was read (the ocean
 * law's (c)).
 * `live-bound-once` (Phase 4 Task 35): the shade pass keeps the first record a field's `shade.live` gave and binds it on
 * every later draw, so a field that swaps its live texture is still read through the old one (shade.ts `liveOf`).
 */
export const TEST_FAULTS = ["nofinish", "nopalette", "runs-hidden", "dpr3", "nofallback", "ignores-reduced", "detail-dead", "spec-fixed-light", "stale-picture", "stateless-settle-ignored", "settle-tick-off", "static-caustics", "layer-at-floor", "picture-on-active-unit", "rest-ignored", "rest-ignored-paper", "rest-ignored-matte", "rest-ignored-denim", "rest-ignored-sheen", "detail-tone-shift", "tone-read-once", "shadow-baked", "shadow-same-side", "shadow-spec-only", "shadow-reads-ink", "shadow-ground-leak", "halftone-lit-fixed", "tilt-surface-fixed", "tilt-leave-snaps", "iridescence-clock", "iridescence-pointer-x", "iridescence-no-groove", "iridescence-white", "iridescence-flat-normal", "iridescence-place-hue", "film-place-hue", "film-clock", "film-no-thickness", "film-no-angle", "film-view-normal", "fill-grey", "fill-painted", "fill-shadowed", "fill-gobo-shadowed", "fill-stale-palette", "surround-part-stale", "bounce-constant", "bounce-white", "bounce-even", "bounce-shadowed", "gobo-on-albedo", "gobo-fixed", "gobo-tilt-slide", "backlight-through-ink", "backlight-painted", "backlight-untoned", "backlight-ground-spill", "absorb-flat-tint", "absorb-grey", "fresnel-constant", "fresnel-albedo", "fresnel-f0-fixed", "fresnel-exponent", "linear-clamped", "linear-shouldered", "linear-encoded", "host-own-loop", "host-prepare-waits", "host-capped-step", "host-ignores-rect", "host-frag-at-window", "host-leaves-blend", "host-linear-unblended", "host-text-at-window", "quality-flattens-relief", "camera-view-fixed", "camera-no-plane", "sky-albedo", "sky-fill-unscaled", "sky-fill-halved", "sun-fixed", "sun-sheet-fixed", "sun-in-sky", "fog-constant-grey", "haze-screen-gradient", "haze-screen-row", "halo-fixed", "scatter-march-no-jitter", "footprint-none", "footprint-dropped", "footprint-unfiltered", "studio-panel-baked", "reflect-painted", "reflect-fixed", "reflect-half-tilt", "reflect-with-tilt", "reflect-unkept", "live-bound-once", "artist-sky-stale", "sky-mirror-unscaled", "ocean-analytic-no-filter", "ocean-analytic-slow", "ocean-analytic-slow-long", "ocean-analytic-against", "ocean-wind-ignored", "ocean-analytic-flat", "conserve-clamp", "conserve-zero", "conserve-mirror-one", "conserve-fill-double", "sea-glint-fixed", "sea-mask-pixel", "sea-spread-linear", "sea-fresnel-flat", "sea-flat", "export-baked-light", "export-flat-normal", "export-rough-inverted"] as const;
export type TestFault = (typeof TEST_FAULTS)[number];

/**
 * The `surround-part-stale` fault's weight on the first palette (builder, set before any reading): two thirds stale, so
 * the reflection follows the sky's tokens a third of the way. A third is the plain fraction under 1 / 2.25, the most a
 * near miss can follow when the gap rule's 1.5 margin is to hold on both sides of an honest reading near 1; and a pool
 * mirror that follows a third of the way passed (c)'s Task 2d limit (a third of the pool's 0.084 is 0.028, over 0.014).
 */
export const PART_STALE = 2 / 3;

/**
 * Two resolves of one light mixed number by number, `w` of `a` and the rest of `b` (the `surround-part-stale` fault).
 * Every value the two share (a direction, a shape, a term) is kept as it is; only what the palette moves (its colours) mixes.
 */
export function mixUniforms(a: Uniforms, b: Uniforms, w: number): Uniforms {
  const mix = (x: number, y: number) => (x === y ? y : w * x + (1 - w) * y);
  return Object.fromEntries(Object.entries(b).map(([k, v]) => {
    const u = a[k];
    if (typeof v === "number") return [k, typeof u === "number" ? mix(u, v) : v];
    return [k, Array.isArray(u) && u.length === v.length ? v.map((y, i) => mix(u[i]!, y)) : v];
  }));
}

/** The planted fault a page asks for, "" for none. A name the engine does not know throws: read as no fault, it would let a fault row test an honest page. */
export function testFault(name: unknown): TestFault | "" {
  if (name === undefined || name === "") return "";
  const known = TEST_FAULTS.find((f) => f === name);
  if (known === undefined) throw new Error(`paint-kit: __PAINT_TEST_FAULT names no planted fault: ${JSON.stringify(name)}`);
  return known;
}

/** The test faults the shade source switches on with a `#define` (read by the lights' and materials' GLSL). */
export const FAULT_DEFINES: Partial<Record<TestFault | "", string>> = {
  "ocean-analytic-no-filter": "#define PK_FAULT_OCEAN_ANALYTIC_NO_FILTER\n",
  "ocean-analytic-slow": "#define PK_FAULT_OCEAN_ANALYTIC_SLOW\n",
  "ocean-analytic-flat": "#define PK_FAULT_OCEAN_ANALYTIC_FLAT\n",
  "ocean-analytic-slow-long": "#define PK_FAULT_OCEAN_ANALYTIC_SLOW_LONG\n",
  "ocean-analytic-against": "#define PK_FAULT_OCEAN_ANALYTIC_AGAINST\n",
  "ocean-wind-ignored": "#define PK_FAULT_OCEAN_WIND_IGNORED\n",
  "conserve-clamp": "#define PK_FAULT_CONSERVE_CLAMP\n",
  "conserve-zero": "#define PK_FAULT_CONSERVE_ZERO\n",
  "conserve-mirror-one": "#define PK_FAULT_CONSERVE_MIRROR_ONE\n",
  "conserve-fill-double": "#define PK_FAULT_CONSERVE_FILL_DOUBLE\n",
  // Read in the sea glint's lobe (glsl/ocean.ts glslSeaGlint), which shadeSource gives the declared direction to bake.
  "sea-glint-fixed": "#define PK_FAULT_SEA_GLINT_FIXED\n",
  "sea-mask-pixel": "#define PK_FAULT_SEA_MASK_PIXEL\n",
  "sea-spread-linear": "#define PK_FAULT_SEA_SPREAD_LINEAR\n",
  // Read in lights/surround.ts pkSurroundSpread (under PK_CAMERA): the sea's Fresnel from the flat plane's normal.
  "sea-fresnel-flat": "#define PK_FAULT_SEA_FRESNEL_FLAT\n",
  // Read in glsl/ocean.ts, in both seas (Task 4b): the sea has no waves, so its height and slope read 0 (the relief law's sea branch).
  "sea-flat": "#define PK_FAULT_SEA_FLAT\n",
  "export-baked-light": "#define PK_FAULT_EXPORT_BAKED_LIGHT\n",
  "export-flat-normal": "#define PK_FAULT_EXPORT_FLAT_NORMAL\n",
  "export-rough-inverted": "#define PK_FAULT_EXPORT_ROUGH_INVERTED\n",
  "static-caustics": "#define PK_FAULT_STATIC_CAUSTICS\n",
  "layer-at-floor": "#define PK_FAULT_LAYER_AT_FLOOR\n",
  "detail-tone-shift": "#define PK_FAULT_DETAIL_TONE_SHIFT\n",
  "shadow-same-side": "#define PK_FAULT_SHADOW_SAME_SIDE\n",
  "shadow-spec-only": "#define PK_FAULT_SHADOW_SPEC_ONLY\n",
  "shadow-reads-ink": "#define PK_FAULT_SHADOW_READS_INK\n",
  "shadow-ground-leak": "#define PK_FAULT_SHADOW_GROUND_LEAK\n",
  "halftone-lit-fixed": "#define PK_FAULT_HALFTONE_LIT_FIXED\n",
  "iridescence-clock": "#define PK_FAULT_IRIDESCENCE_CLOCK\n",
  "iridescence-pointer-x": "#define PK_FAULT_IRIDESCENCE_POINTER_X\n",
  "iridescence-no-groove": "#define PK_FAULT_IRIDESCENCE_NO_GROOVE\n",
  "iridescence-white": "#define PK_FAULT_IRIDESCENCE_WHITE\n",
  "iridescence-flat-normal": "#define PK_FAULT_IRIDESCENCE_FLAT_NORMAL\n",
  "iridescence-place-hue": "#define PK_FAULT_IRIDESCENCE_PLACE_HUE\n",
  "film-place-hue": "#define PK_FAULT_FILM_PLACE_HUE\n",
  "film-clock": "#define PK_FAULT_FILM_CLOCK\n",
  "film-no-thickness": "#define PK_FAULT_FILM_NO_THICKNESS\n",
  "film-no-angle": "#define PK_FAULT_FILM_NO_ANGLE\n",
  "film-view-normal": "#define PK_FAULT_FILM_VIEW_NORMAL\n",
  "fill-painted": "#define PK_FAULT_FILL_PAINTED\n",
  "fill-shadowed": "#define PK_FAULT_FILL_SHADOWED\n",
  "fill-gobo-shadowed": "#define PK_FAULT_FILL_GOBO_SHADOWED\n",
  "bounce-constant": "#define PK_FAULT_BOUNCE_CONSTANT\n",
  "bounce-white": "#define PK_FAULT_BOUNCE_WHITE\n",
  "bounce-even": "#define PK_FAULT_BOUNCE_EVEN\n",
  "bounce-shadowed": "#define PK_FAULT_BOUNCE_SHADOWED\n",
  "gobo-on-albedo": "#define PK_FAULT_GOBO_ON_ALBEDO\n",
  "gobo-fixed": "#define PK_FAULT_GOBO_FIXED\n",
  "gobo-tilt-slide": "#define PK_FAULT_GOBO_TILT_SLIDE\n",
  "backlight-through-ink": "#define PK_FAULT_BACKLIGHT_THROUGH_INK\n",
  "backlight-painted": "#define PK_FAULT_BACKLIGHT_PAINTED\n",
  "backlight-untoned": "#define PK_FAULT_BACKLIGHT_UNTONED\n",
  "backlight-ground-spill": "#define PK_FAULT_BACKLIGHT_GROUND_SPILL\n",
  "absorb-flat-tint": "#define PK_FAULT_ABSORB_FLAT_TINT\n",
  "absorb-grey": "#define PK_FAULT_ABSORB_GREY\n",
  "fresnel-constant": "#define PK_FAULT_FRESNEL_CONSTANT\n",
  "fresnel-albedo": "#define PK_FAULT_FRESNEL_ALBEDO\n",
  "fresnel-f0-fixed": "#define PK_FAULT_FRESNEL_F0_FIXED\n",
  "fresnel-exponent": "#define PK_FAULT_FRESNEL_EXPONENT\n",
  "reflect-painted": "#define PK_FAULT_REFLECT_PAINTED\n",
  "reflect-fixed": "#define PK_FAULT_REFLECT_FIXED\n",
  "reflect-half-tilt": "#define PK_FAULT_REFLECT_HALF_TILT\n",
  "reflect-with-tilt": "#define PK_FAULT_REFLECT_WITH_TILT\n",
  "reflect-unkept": "#define PK_FAULT_REFLECT_UNKEPT\n",
  "linear-clamped": "#define PK_FAULT_LINEAR_CLAMPED\n",
  "linear-shouldered": "#define PK_FAULT_LINEAR_SHOULDERED\n",
  "linear-encoded": "#define PK_FAULT_LINEAR_ENCODED\n",
  "quality-flattens-relief": "#define PK_FAULT_QUALITY_FLATTENS_RELIEF\n",
  "camera-view-fixed": "#define PK_FAULT_CAMERA_VIEW_FIXED\n",
  "camera-no-plane": "#define PK_FAULT_CAMERA_NO_PLANE\n",
  "sky-albedo": "#define PK_FAULT_SKY_ALBEDO\n",
  "sky-fill-unscaled": "#define PK_FAULT_SKY_FILL_UNSCALED\n",
  "sky-fill-halved": "#define PK_FAULT_SKY_FILL_HALVED\n",
  "sky-mirror-unscaled": "#define PK_FAULT_SKY_MIRROR_UNSCALED\n",
  "sun-fixed": "#define PK_FAULT_SUN_FIXED\n",
  "sun-sheet-fixed": "#define PK_FAULT_SUN_SHEET_FIXED\n",
  "sun-in-sky": "#define PK_FAULT_SUN_IN_SKY\n",
  "fog-constant-grey": "#define PK_FAULT_FOG_CONSTANT_GREY\n",
  "haze-screen-gradient": "#define PK_FAULT_HAZE_SCREEN_GRADIENT\n",
  "haze-screen-row": "#define PK_FAULT_HAZE_SCREEN_ROW\n",
  "halo-fixed": "#define PK_FAULT_HALO_FIXED\n",
  "scatter-march-no-jitter": "#define PK_FAULT_SCATTER_MARCH_NO_JITTER\n",
  "footprint-none": "#define PK_FAULT_FOOTPRINT_NONE\n",
  "footprint-dropped": "#define PK_FAULT_FOOTPRINT_DROPPED\n",
  "footprint-unfiltered": "#define PK_FAULT_FOOTPRINT_UNFILTERED\n",
};

/** The fault the page asks for, as it is: `testFault` checks the name. */
export const askedFault = (): unknown => (globalThis as { __PAINT_TEST_FAULT?: unknown }).__PAINT_TEST_FAULT;
/** Whether the page asks for this fault. */
export const faultOn = (name: TestFault): boolean => askedFault() === name;
