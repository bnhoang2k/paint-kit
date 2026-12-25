// paint(): wires palette, fields, sheet, shade pass and frame loop to one canvas, and installs the hook. paint(host):
// the same core drawn into a host's box of its target on the host's clock, with no loop, canvas, fallback or
// reduced-motion read of its own (host mode, host.ts).
import { HOST_CAMERA_OPTION, HOST_CAMERA_READ, HOST_CAMERA_SET, cameraMatrices, checkCamera, checkCameraUse, checkPerspectiveUse, sheetCamera } from "./camera.js";
import { enterFallback, lawsOf } from "./fallback.js";
import { DEFAULT_GRAIN } from "./finish.js";
import { checkAir } from "./glsl/air.js";
import { mulberry32 } from "./glsl/noise.js";
import { HOST_READ_FAILED, HOST_READ_MULTISAMPLED, LINEAR_NEEDS_FLOAT, LINEAR_TARGET_INCOMPLETE, fieldReport, installHook } from "./hook.js";
import { hostClock, hostMount, isHost } from "./host.js";
import { STEP, createLoop } from "./loop.js";
import { MIN_CELL } from "./fields/halftone.js";
import { rampAt, rampColours } from "./palette.js";
import { canvasMount } from "./mount.js";
import { checkTilt, createPointer, createTilt, tiltTurn } from "./pointer.js";
import { displayVariant, assertOneShadow, assertOneSurround, createShade, fieldChunks, unitsOf } from "./shade.js";
import { EXPORT_NEEDS_FLOAT, checkExport } from "./export.js";
import { surroundProbe, waterProbe, waterProbeRows } from "./probe.js";
import { assertAbsorbMetres, assertGlintOcean } from "./materials/water.js";
import { checkScatterAir } from "./lights/lamp.js";
import { fillGreyUniforms, sky } from "./lights/sky.js";
import { skyData } from "./lights/sun.js";
import { checkStudioUp, STUDIO_PANEL_COLOURS } from "./lights/studio.js";
import { createSheet } from "./sheet.js";
import { createDerive } from "./derive.js";
import { buildBeside, inTurn } from "./background.js";
import { deferPrograms } from "./gl.js";
import { withHostState } from "./gl-state.js";
import { checkFieldSurface, checkPointerSurface } from "./surface.js";
export const MAX_DPR = 1.5;
/** A host whose `gl` is not a WebGL2 context. */
export const HOST_NEEDS_WEBGL2 = "paint-kit: PaintHost.gl must be a WebGL2 context";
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
 * `film-place-hue` adds to the OPD an offset that ramps with the pixel's x (glsl/film.ts `filmPlaceHueSlope`);
 * `film-clock` cycles the OPD on the paint clock, 120 nm a second; `film-no-thickness` sets the thickness to the range's
 * middle and ignores `param`; `film-no-angle` takes no angle, so the colour comes from `param` alone;
 * `film-view-normal` reads n.v in place of v.h.
 * The sky faults (Phase 4 Task 6), on `lights.sky` (lights/sky.ts): `fill-grey` gives the sky's two colours the first
 * key's or lamp's hue at their own luminance (a TypeScript branch on the resolved uniforms, `fillGreyUniforms`), so the
 * fill is the key's light made dimmer; `fill-painted` replaces the sky's fill with a grey light that ignores its `fill`
 * prop and multiplies the sky's colour into every pixel whose light is under twice that fill, a blue wash painted into
 * the dark pixels that stays with the sky off; `sky-on-every-page` appends a default sky (`FAULT_SKY`) to every paint's
 * lights that has no surround, the leak the frame baseline must catch (a kept bar gains a fill it never asked for);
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
 * `live-bound-once` (Phase 4 Task 35): the shade pass keeps the first record a field's `shade.live` gave and binds it on
 * every later draw, so a field that swaps its live texture is still read through the old one (shade.ts `liveOf`).
 */
export const TEST_FAULTS = ["nofinish", "nopalette", "runs-hidden", "dpr3", "nofallback", "ignores-reduced", "detail-dead", "spec-fixed-light", "stale-picture", "stateless-settle-ignored", "settle-tick-off", "static-caustics", "layer-at-floor", "picture-on-active-unit", "rest-ignored", "rest-ignored-paper", "rest-ignored-matte", "rest-ignored-denim", "rest-ignored-sheen", "detail-tone-shift", "tone-read-once", "shadow-baked", "shadow-same-side", "shadow-spec-only", "shadow-reads-ink", "shadow-ground-leak", "halftone-lit-fixed", "tilt-surface-fixed", "tilt-leave-snaps", "iridescence-clock", "iridescence-pointer-x", "iridescence-no-groove", "iridescence-white", "iridescence-flat-normal", "iridescence-place-hue", "film-place-hue", "film-clock", "film-no-thickness", "film-no-angle", "film-view-normal", "fill-grey", "fill-painted", "sky-on-every-page", "fill-shadowed", "fill-gobo-shadowed", "fill-stale-palette", "surround-part-stale", "bounce-constant", "bounce-white", "bounce-even", "bounce-shadowed", "gobo-on-albedo", "gobo-fixed", "gobo-tilt-slide", "backlight-through-ink", "backlight-painted", "backlight-untoned", "backlight-ground-spill", "absorb-flat-tint", "absorb-grey", "fresnel-constant", "fresnel-albedo", "fresnel-f0-fixed", "fresnel-exponent", "linear-clamped", "linear-shouldered", "linear-encoded", "host-own-loop", "host-prepare-waits", "host-capped-step", "host-ignores-rect", "host-frag-at-window", "host-leaves-blend", "host-linear-unblended", "host-text-at-window", "quality-flattens-relief", "camera-view-fixed", "camera-no-plane", "sky-albedo", "sky-fill-unscaled", "sky-fill-halved", "sun-fixed", "sun-sheet-fixed", "sun-in-sky", "fog-constant-grey", "haze-screen-gradient", "haze-screen-row", "halo-fixed", "scatter-march-no-jitter", "footprint-none", "footprint-dropped", "footprint-unfiltered", "studio-panel-baked", "reflect-painted", "reflect-fixed", "reflect-half-tilt", "reflect-with-tilt", "reflect-unkept", "live-bound-once", "artist-sky-stale", "sky-mirror-unscaled", "ocean-analytic-no-filter", "ocean-analytic-slow", "ocean-analytic-slow-long", "ocean-analytic-against", "ocean-analytic-flat", "conserve-clamp", "conserve-zero", "conserve-mirror-one", "conserve-fill-double", "sea-glint-fixed", "sea-mask-pixel", "sea-spread-linear", "sea-fresnel-flat", "sea-flat", "export-baked-light", "export-flat-normal", "export-rough-inverted"];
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
export function mixUniforms(a, b, w) {
    const mix = (x, y) => (x === y ? y : w * x + (1 - w) * y);
    return Object.fromEntries(Object.entries(b).map(([k, v]) => {
        const u = a[k];
        if (typeof v === "number")
            return [k, typeof u === "number" ? mix(u, v) : v];
        return [k, Array.isArray(u) && u.length === v.length ? v.map((y, i) => mix(u[i], y)) : v];
    }));
}
/** The planted fault a page asks for, "" for none. A name the engine does not know throws: read as no fault, it would let a fault row test an honest page. */
export function testFault(name) {
    if (name === undefined || name === "")
        return "";
    const known = TEST_FAULTS.find((f) => f === name);
    if (known === undefined)
        throw new Error(`paint-kit: __PAINT_TEST_FAULT names no planted fault: ${JSON.stringify(name)}`);
    return known;
}
/** The test faults the shade source switches on with a `#define` (read by the lights' and materials' GLSL). */
export const FAULT_DEFINES = {
    "ocean-analytic-no-filter": "#define PK_FAULT_OCEAN_ANALYTIC_NO_FILTER\n",
    "ocean-analytic-slow": "#define PK_FAULT_OCEAN_ANALYTIC_SLOW\n",
    "ocean-analytic-flat": "#define PK_FAULT_OCEAN_ANALYTIC_FLAT\n",
    "ocean-analytic-slow-long": "#define PK_FAULT_OCEAN_ANALYTIC_SLOW_LONG\n",
    "ocean-analytic-against": "#define PK_FAULT_OCEAN_ANALYTIC_AGAINST\n",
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
/**
 * The sky the test fault 'sky-on-every-page' appends: the deck's sky level, 0.31 (spec, "The rig": the deck's paper light,
 * teardown-report.md), from the ramp's first accent stop at the zenith to the ground at the horizon. Any lit sky would do:
 * the fault only has to add light a kept bar never asked for.
 */
const FAULT_SKY = { level: 0.31, zenith: 0.25, horizon: 0 };
const clamp01 = (v) => Math.min(1, Math.max(0, v));
/**
 * A host draw's quality (`HostDraw.quality`): unset is 1; a number is clamped to 0..1 (so -1 draws as 0 and 2 as 1);
 * NaN, or anything not a number, throws, since no quality could be meant by it.
 */
const qualityOf = (q) => {
    if (q === undefined)
        return 1;
    if (typeof q !== "number" || Number.isNaN(q))
        throw new RangeError(`paint-kit: draw's quality is a number from 0 to 1, got ${String(q)}`);
    return clamp01(q);
};
const urlNumber = (q, k) => {
    const v = q.get(k);
    const n = v === null || v.trim() === "" ? NaN : Number(v);
    return Number.isFinite(n) ? n : undefined;
};
/** The screen's per-slot weights for the shade pass: 1 for each listed slot, 0 for the rest; every slot when unset. */
const slotWeights = (slots) => [0, 1, 2, 3].map((i) => (slots === undefined || slots.includes(i) ? 1 : 0));
/** Throws on options no frame could draw, before anything starts. */
function check(o) {
    const n = o.materials?.length ?? 0;
    if (n < 1 || n > 4)
        throw new RangeError(`paint-kit: paint takes 1 to 4 materials, got ${n}`);
    assertOneShadow(o.lights ?? []);
    assertOneSurround(o.lights ?? []);
    assertAbsorbMetres(o.materials ?? [], o.fields ?? []);
    assertGlintOcean(o.materials ?? [], o.fields ?? []);
    if (o.metres !== undefined && !(typeof o.metres === "number" && Number.isFinite(o.metres) && o.metres > 0))
        throw new RangeError(`paint-kit: metres must be a number over 0 (the sheet's short side in metres), got ${o.metres}`);
    const ht = o.finish?.halftone;
    if (ht) {
        for (const k of ["cell", "angle", "ground"])
            if (!Number.isFinite(ht[k]))
                throw new RangeError(`paint-kit: finish.halftone.${k} must be a number, got ${ht[k]}`);
        if (ht.slots !== undefined) {
            if (!Array.isArray(ht.slots) || ht.slots.length === 0)
                throw new RangeError("paint-kit: finish.halftone.slots must list at least one slot, or be left out for every slot");
            for (const s of ht.slots)
                if (!Number.isInteger(s) || s < 0 || s >= n)
                    throw new RangeError(`paint-kit: finish.halftone.slots: ${s} is not a material slot (0 to ${n - 1})`);
        }
    }
}
/**
 * `PaintOptions.up` resolved: unset is +z (the sheet lying flat under the sky); any other vector is scaled to unit
 * length. Throws a RangeError on a vector that is not three finite numbers, or on the zero vector, which has no direction.
 */
export function worldUp(up) {
    if (up === undefined)
        return [0, 0, 1];
    if (!(Array.isArray(up) && up.length === 3 && up.every((v) => typeof v === "number" && Number.isFinite(v))))
        throw new RangeError(`paint-kit: up must be [x, y, z], three finite numbers, got ${JSON.stringify(up)}`);
    const len = Math.hypot(up[0], up[1], up[2]);
    if (len === 0)
        throw new RangeError("paint-kit: up must not be the zero vector [0, 0, 0]: it has no direction");
    return [up[0] / len, up[1] / len, up[2] / len];
}
/** `ease`: the pointer ease in force (paint's `pointer.ease`, fixed at start), which a tilt driven by the pointer needs. */
function resolve(o, url, ease, faultSky = false) {
    check(o);
    // The test fault 'sky-on-every-page': a paint with no surround gets one (a paint that has one keeps it alone).
    const lights = faultSky && !o.lights.some((l) => l.surround) ? [...o.lights, sky(FAULT_SKY)] : o.lights;
    const r = {
        seed: (url && urlNumber(url, "seed")) ?? o.seed,
        detail: clamp01((url && urlNumber(url, "detail")) ?? o.detail ?? 0.5),
        palette: o.palette,
        fields: o.fields,
        materials: o.materials,
        lights,
        grain: o.finish?.grain ?? DEFAULT_GRAIN,
        halftone: o.finish?.halftone ?? null,
        sheetScale: o.sheetScale ?? 1,
        tilt: checkTilt(o.tilt, ease),
        up: worldUp(o.up),
        camera: checkCamera(o.camera),
        air: checkAir(o.air),
        exportRepeat: o.exportRepeat ?? true,
        metres: o.metres,
    };
    // What a perspective camera cannot draw (camera.ts): at paint, and at every set, setCamera and setLight that resolves.
    checkCameraUse(r.camera, r.fields, r.lights, r.tilt);
    // A lamp's halo reads the air (lights/lamp.ts): a scatter on a paint with no air is refused, not drawn as nothing.
    checkScatterAir(r.air, r.lights);
    // A studio's panels sit above the horizon about up (lights/studio.ts): checked here, where up is known.
    checkStudioUp(r.lights, r.up);
    return r;
}
function settings(url) {
    const fault = globalThis.__PAINT_TEST_FAULT;
    return {
        startT: urlNumber(url, "t") ?? null,
        noFloat: url.get("nofloat") === "1",
        fault: testFault(fault),
    };
}
/** `stateful` unset: fields that grow or move points keep state. */
const stateful = (r) => r.rt.stateful ?? (r.field.kind === "grown" || r.field.kind === "points");
export function paint(target, opts) {
    // Host mode's construction issues GL (the sheet's targets and programs, each field's init) inside the host's save,
    // baseline and restore, as every later call does (`hosted` below). A gl that is not WebGL2 reaches paintOn's error.
    if (!isHost(target) || !isWebGL2(target.gl))
        return paintOn(target, opts);
    return withHostState(target.gl, unitsOf(opts.materials ?? [], opts.fields ?? []), leavesBlend(), () => paintOn(target, opts));
}
/**
 * `paint` for a host, with the shaders built beside the page (background.ts): a browser may take a second to build them
 * the first time a visitor comes, and `paint` with its first `draw` holds the page for all of it. The promise gives the
 * painter once everything the first draw needs is built, and nothing is drawn before that. Pass the first draw's options
 * as `d`: a camera takes other shaders than the view straight down. It rejects with the error `paint` or that draw would
 * throw, and leaves nothing behind.
 */
export async function prepare(host, opts, d) {
    const camera = d?.camera == null ? null : sheetCamera(d.camera);
    if (!isWebGL2(host.gl))
        throw new TypeError(HOST_NEEDS_WEBGL2);
    const gl = host.gl;
    const make = () => withHostState(gl, unitsOf(opts.materials ?? [], opts.fields ?? []), leavesBlend(), () => paintOn(host, opts, { camera }));
    const { made, programs } = await inTurn(() => deferPrograms(gl, make));
    const beside = globalThis.__PAINT_TEST_FAULT !== "host-prepare-waits";
    try {
        if (beside)
            await Promise.all(programs.map((p) => inTurn(() => buildBeside(p))));
        for (const p of programs)
            await inTurn(() => p.build());
    }
    catch (e) {
        made.dispose();
        throw e;
    }
    return made;
}
const isWebGL2 = (gl) => typeof WebGL2RenderingContext !== "undefined" && gl instanceof WebGL2RenderingContext;
const leavesBlend = () => globalThis.__PAINT_TEST_FAULT === "host-leaves-blend";
/**
 * Host mode: the hook's engine-handle members that skip the save, baseline and restore, because they issue no GL of
 * their own. Each either reads or sets plain values (in host mode the loop's `redraw` and `refresh` issue no GL: the
 * next host draw does), or reaches GL only through a member that saves and restores itself: `painter.set` (setLights,
 * setDetail, setGrain, setMaterials), `hookDraw` (setTime, through the host loop's `freeze`) and the palette watcher's
 * `onPalette` (paletteChanged). `sky` reads the lights' uniforms as drawn, plain numbers. In host mode `camera` throws while a host camera is in force, and `setCamera` always
 * throws, both before any GL (the host owns the camera).
 * Every other member, and every painter member, is wrapped: a new member is guarded unless it is named here.
 */
const NO_GL = ["setTime", "time", "setPointerPath", "setTilt", "tilt", "tiltOptions", "up", "air", "setAir", "unbounded", "camera", "setCamera", "sky", "lights", "hold", "setLights", "setDetail", "detail", "grain", "setGrain", "screen", "setScreen", "setReduced", "setAlbedoView", "paletteChanged", "tokens", "laws", "fields", "fieldReports", "materials", "setMaterials", "motion", "info"];
/** `first`: `prepare`'s, the camera of the host's first draw in the sheet's frame. The draw's programs are built then, and nothing is drawn. */
function paintOn(target, opts, first) {
    // Host mode: the host owns the context, the target and the clock. `canvas` is null there, and every canvas-only
    // part below (the fallback, the context-lost handler, the loop, the reduced-motion read) is off.
    const host = isHost(target) ? target : null;
    const canvas = host ? null : target;
    const url = new URLSearchParams(location.search);
    const env = settings(url);
    const faultSky = env.fault === "sky-on-every-page";
    let o = resolve(opts, url, opts.pointer?.ease, faultSky);
    // Host mode: the host owns the camera (HostDraw.camera), so the painter's own camera stays ortho (at paint and at
    // every Painter.set, before anything changes).
    const hostOrtho = (c) => {
        if (host && c.kind !== "ortho")
            throw new Error(HOST_CAMERA_OPTION);
    };
    hostOrtho(o.camera);
    // The air the hook's `setAir` set (null: the page's own, `o.air`); it changes the uniform only (shade.ts `uAir`).
    let airSet = null;
    // The camera the page declared: the hook's `setCamera(null)` puts it back.
    const declaredCamera = o.camera;
    // The test fault 'haze-screen-gradient': the camera the page painted with, kept at paint and at a page's own
    // Painter.set that names a camera, but not at the hook's setCamera (`hookCamera`); the fault's haze reads distance
    // through it (glsl/air.ts pkHazeKeep). Honest paints read neither.
    const hazeFault = env.fault === "haze-screen-gradient";
    let paintedCamera = o.camera;
    let hookCamera = false;
    // The detail-dead fault: the dial is wired to nothing, so the page's declared detail stays.
    const declaredDetail = clamp01(opts.detail ?? 0.5);
    const dial = () => {
        if (env.fault === "detail-dead")
            o.detail = declaredDetail;
    };
    dial();
    const maxDpr = env.fault === "dpr3" ? Infinity : MAX_DPR;
    const followsPalette = env.fault !== "nopalette";
    const fallbackOn = env.fault !== "nofallback";
    const fallbackInput = () => ({ palette: o.palette, fields: o.fields, materials: o.materials, lights: o.lights, up: o.up, air: o.air, camera: o.camera, tilt: o.tilt, dpr: Math.min(window.devicePixelRatio || 1, maxDpr) });
    // A host's context is the host's: host mode has no 2D fallback, so anything but a WebGL2 context is a named error.
    if (host && !isWebGL2(host.gl))
        throw new TypeError(HOST_NEEDS_WEBGL2);
    const gl = canvas ? canvas.getContext("webgl2", { alpha: false, antialias: false, depth: false, premultipliedAlpha: false }) : host.gl;
    if (!gl) {
        if (!fallbackOn)
            throw new Error("paint-kit: WebGL2 is not available");
        const fb = enterFallback(canvas, fallbackInput());
        return { set() { }, dispose: () => fb.dispose(), maxTextureSize: 0 };
    }
    const mount = canvas ? canvasMount(canvas, maxDpr) : hostMount(host);
    // Host mode with no pointer events: a pointer-following light or a pointer-driven tilt is a named error; with no
    // surface, fields.text is (surface.ts). Both run before any GL object is made, so a refused paint leaves none.
    checkPointerSurface(host !== null, mount.surface, o.lights, o.tilt);
    checkFieldSurface(host !== null, mount.surface, o.fields);
    const float = !env.noFloat && gl.getExtension("EXT_color_buffer_float") !== null;
    if (!float) {
        // The page's one warning for the whole no-float path: fields read `ctx.float` and stay silent. It names grown
        // fields only on a page that runs one (at start).
        const grown = o.fields.some((f) => f.kind === "grown") ? " and grown fields draw nothing" : "";
        console.warn(`paint-kit: float render targets (EXT_color_buffer_float) are off, so the sheet is RGBA8${grown ? "," : " and"} relief is coarser${grown}.`);
    }
    // Host mode's save, baseline and restore around one call (gl-state.ts), over the texture units a shade draw binds now.
    const leaves = leavesBlend();
    const hosted = (fn) => (host ? withHostState(gl, unitsOf(o.materials, o.fields), leaves, fn) : fn());
    const guardMembers = (obj, skip = []) => {
        for (const [k, v] of Object.entries(obj))
            if (typeof v === "function" && !skip.includes(k))
                obj[k] = (...a) => hosted(() => v.apply(obj, a));
    };
    const measure = () => mount.measure(o.sheetScale);
    let size = measure();
    const fieldSize = { w: size.sw, h: size.sh, dpr: size.dpr, cssW: size.cssW };
    // The fields' surface (surface.ts): the mount's. The fault 'host-text-at-window' gives fields.text the window's box
    // in place of the host's surface box.
    const fieldSurface = host && mount.surface && env.fault === "host-text-at-window" ? { ...mount.surface, rect: () => new DOMRect(0, 0, innerWidth, innerHeight) } : mount.surface;
    const needsDir = () => o.fields.some((f) => f.writes.includes("direction"));
    const writesRest = (f) => f.writes.includes("rest");
    const readsRest = env.fault !== "rest-ignored";
    const needsParam = () => o.fields.some((f) => f.writes.includes("param"));
    const makeSheet = () => createSheet(gl, size.sw, size.sh, float, needsDir(), o.fields.some(writesRest), readsRest, needsParam());
    const applySize = () => {
        mount.applySize(size);
        Object.assign(fieldSize, { w: size.sw, h: size.sh, dpr: size.dpr, cssW: size.cssW });
    };
    applySize();
    const rectFault = env.fault === "host-ignores-rect" ? "ignores-rect" : env.fault === "host-frag-at-window" ? "frag-at-window" : "";
    const shade = createShade(gl, float, env.fault !== "nofinish", FAULT_DEFINES[env.fault] ?? "", env.fault === "picture-on-active-unit", env.fault.startsWith("rest-ignored-") ? env.fault.slice("rest-ignored-".length) : "", rectFault, !!host, env.fault === "live-bound-once");
    let sheet = makeSheet();
    let ramp = o.palette.read();
    let lightUniforms = [];
    let materialUniforms = [];
    let inkOn = true;
    // The halftone screen drawn (`setScreen`): the detail check reads its shares with the whole finish off.
    let screenShown = true;
    // The reduced model (`setReduced`): the shade pass's "reduced" variant draws, as three.js's standard material would show it.
    let reducedModel = false;
    // The albedo view (`setAlbedoView`): the shade pass's "albedo" variant draws each pixel as the material's unlit colour.
    let albedoView = false;
    let frames = 0;
    const specFixed = env.fault === "spec-fixed-light";
    // The "fill-grey" fault recolours every surround's resolved colours to the key's hue (lights/sky.ts `fillGreyUniforms`).
    const fillGrey = env.fault === "fill-grey";
    // The "fill-stale-palette" fault resolves every surround against the first ramp the paint read.
    let firstRamp = null;
    const staleSky = env.fault === "fill-stale-palette";
    // The "surround-part-stale" fault mixes every surround's resolved uniforms: PART_STALE against the first ramp.
    const partStale = env.fault === "surround-part-stale";
    const panelBaked = env.fault === "studio-panel-baked";
    const resolveLights = () => {
        firstRamp ??= ramp;
        lightUniforms = o.lights.map((l) => (!l.resolve ? l.uniforms : partStale && l.surround ? mixUniforms(l.resolve(firstRamp), l.resolve(ramp), PART_STALE) : l.resolve(staleSky && l.surround ? firstRamp : ramp)));
        if (fillGrey)
            lightUniforms = fillGreyUniforms(o.lights, lightUniforms, ramp);
        // The test fault 'studio-panel-baked': each studio panel's colour is resolved once, against the first ramp the paint
        // read; the walls still follow (lights/studio.ts STUDIO_PANEL_COLOURS).
        if (panelBaked)
            lightUniforms = lightUniforms.map((u, i) => {
                const l = o.lights[i];
                if (l.id !== "studio" || !l.resolve)
                    return u;
                const first = l.resolve(firstRamp);
                return { ...u, ...Object.fromEntries(STUDIO_PANEL_COLOURS.map((k) => [k, first[k]])) };
            });
    };
    // The light uniforms as drawn now. The "spec-fixed-light" fault keeps the key's lobe at its declared direction,
    // laid last so a key's own per-draw hooks (`follow`) cannot move it.
    // The "shadow-baked" fault holds the casting light's shadow march (its "ray" uniforms) at its declared place.
    const bakedShadow = env.fault === "shadow-baked";
    const rayOf = (l) => Object.fromEntries(Object.entries(l.uniforms).filter(([k]) => k.startsWith("ray")));
    const drawnLights = () => {
        const us = pointer.uniforms(o.lights, lightUniforms, loop.t);
        if (!specFixed && !bakedShadow)
            return us;
        return us.map((u, i) => {
            const l = o.lights[i];
            let v = u;
            if (specFixed && l.id === "key" && l.testPositions)
                v = { ...v, specDir: l.testPositions(0).dir };
            if (bakedShadow && l.shadow && l.testPositions && l.with)
                v = { ...v, ...rayOf(l.with(l.testPositions(0))) };
            return v;
        });
    };
    resolveLights();
    // The materials' palette uniforms (their tone), resolved against the ramp: at start, and again whenever the ramp
    // rebuilds or the materials change. The "tone-read-once" fault skips the rebuild after a palette change.
    const toneFollows = env.fault !== "tone-read-once";
    const resolveMaterials = () => (materialUniforms = o.materials.map((m) => (m.resolve ? { ...m.uniforms, ...m.resolve(ramp) } : m.uniforms)));
    resolveMaterials();
    // The engine-owned pointer, stepped on the clock's ticks (pointer.ts).
    const pointer = createPointer(opts.pointer);
    // The tilt's own eased pointer, with the pointer's ease (pointer.ts `createTilt`). It runs on every page, so a
    // `set({ tilt })` finds it in step; only a page with a `tilt` option draws it.
    const tilt = createTilt(opts.pointer?.ease, env.fault === "tilt-leave-snaps");
    const unlisten = mount.listen(pointer, tilt);
    const tiltNow = () => (o.tilt ? tilt.at(o.tilt) : [0, 0]);
    const surfaceFixed = env.fault === "tilt-surface-fixed";
    // The "iridescence-pointer-x" fault keys the foil's colour to the eased pointer's x (glsl/grating.ts).
    const pointerFault = env.fault === "iridescence-pointer-x";
    // A field's own redraw request (text reflowed): one refresh per task, none once disposed.
    let invalidQueued = false;
    let disposed = false;
    const invalidate = () => {
        if (invalidQueued || disposed)
            return;
        invalidQueued = true;
        queueMicrotask(() => {
            invalidQueued = false;
            // before the first draw of a painter from `prepare` there is nothing to replay: that draw starts every field, with the shaders built for it
            if (!disposed && !fallback && !(first && frames === 0))
                loop.refresh();
        });
    };
    // A field's settle time changed (a waiting burn started): under reduced motion, rest on the new settle frame, as after
    // a re-init through `set`; otherwise redraw, as `invalidate`. One per task, none once disposed.
    let resettleQueued = false;
    const resettle = () => {
        if (resettleQueued || disposed)
            return;
        resettleQueued = true;
        queueMicrotask(() => {
            resettleQueued = false;
            if (disposed || fallback)
                return;
            if (!settleIfReduced(true))
                loop.refresh();
        });
    };
    const initField = (field, i) => {
        const ctx = { seed: o.seed, rand: mulberry32(o.seed + Math.imul(i + 1, 0x9e3779b9)), detail: o.detail, size: fieldSize, surface: fieldSurface, float, invalidate, resettle, colours: () => rampColours(ramp) };
        const rt = field.init(gl, ctx);
        if (writesRest(field) && !rt.drawRest)
            throw new Error(`paint-kit: a ${field.kind} field writes "rest" but has no drawRest`);
        return { field, ctx, rt };
    };
    let runs = o.fields.map(initField);
    const disposeRuns = () => runs.forEach((r) => r.rt.dispose());
    // Ink shown by source (`setInk(on, source)`): a hidden source's ink is not committed to the sheet.
    const inkShown = { text: true, picture: true };
    const inkSourceOf = (f) => (f.kind === "ink" ? "text" : "picture");
    // Every rest pass draws first (in list order), so every field can be carried by the rest image they leave. Then
    // every field's other passes draw and commit in list order, so slot and direction (last writer wins) keep the
    // list's precedence. A field that writes only "rest" has nothing to commit.
    const restOnly = (f) => f.writes.every((c) => c === "rest");
    // Field draws since the painter was made: the sheet's version, which derive.ts keys its derived data and mips on
    // (a camera move draws no fields, so it derives and mips nothing). Read by the hook's info().prep.
    let fieldDraws = 0;
    const drawFields = (t, dt, only) => {
        fieldDraws++;
        sheet.begin();
        for (const r of runs)
            if (writesRest(r.field) && (!only || only(r)))
                r.rt.drawRest(sheet, t, dt);
        for (const r of runs) {
            if ((only && !only(r)) || restOnly(r.field))
                continue;
            sheet.clearOut();
            r.rt.draw(sheet, t, dt);
            sheet.commit(inkShown[inkSourceOf(r.field)] ? r.field.writes : r.field.writes.filter((c) => c !== "ink"));
        }
    };
    // The quality of the last host draw (`HostDraw.quality`, clamped): every shade draw in host mode uses it, the hook's
    // own-target linear read too, so a read shows the frame the last draw made. A draw with no quality is quality 1.
    let hostQuality = 1;
    // The camera of the last host draw (`HostDraw.camera` in the sheet's frame, camera.ts `sheetCamera`: the camera and
    // the model together), null for the ortho view: every shade draw in host mode uses it, the hook's own-target linear
    // read and the hook's own draws (`hookDraw`) too, so a hook draw redraws the view the host asked for.
    let hostCamera = null;
    // A standalone perspective camera's uniforms for this rect's aspect (a resize follows); in host mode, the last draw's.
    const cameraNow = () => (host ? hostCamera : o.camera.kind === "perspective" ? cameraMatrices(o.camera, size.w / size.h) : null);
    // `output` and `target`: the linear read draws the linear output into its own float target (engine.readLinear); host
    // mode draws its output into the host's framebuffer at the rect (`rect`).
    // Baked sheet detail under a perspective camera (derive.ts): made at the first perspective draw, so a page that stays
    // ortho never compiles, allocates or runs any of it. Before each perspective draw the sheet is derived and mipped if
    // it changed since (by `fieldDraws`), its textures sample trilinear for that one draw, then go back to NEAREST.
    let derive = null;
    const shadeNow = (output = "display", target = null, rect) => {
        const camera = cameraNow();
        if (!camera)
            return shadeDraw(output, target, rect, camera);
        derive ??= createDerive(gl, float);
        derive.prepare(sheet, fieldDraws, o.materials);
        derive.sampling(sheet, true);
        try {
            shadeDraw(output, target, rect, camera);
        }
        finally {
            derive.sampling(sheet, false);
        }
    };
    const shadeDraw = (output, target, rect, camera) => shade.draw(shadeInput(output, target, rect, camera));
    // Everything one shade draw reads, as the paint is now. The probe passes (`probeRun`) take it too, so they see the same uniforms.
    const shadeInput = (output, target, rect, camera) => ({
        ...(camera && derive ? { derived: o.materials.map((_, n) => derive.derived(n)) } : {}),
        ...(camera && derive?.moments() ? { moments: derive.moments().tex } : {}),
        ...(output === "linear" ? { output, target } : {}),
        ...(rect ? { output, target, rect } : {}),
        ...(displayVariant({ reducedModel, exportRepeat: o.exportRepeat, albedoView }) ? { variant: displayVariant({ reducedModel, exportRepeat: o.exportRepeat, albedoView }) } : {}),
        ...(o.metres !== undefined ? { sheetMm: o.metres * 1000 } : {}),
        sheet,
        width: size.w,
        height: size.h,
        ramp,
        materials: o.materials,
        materialUniforms,
        lights: o.lights,
        lightUniforms: drawnLights(),
        fields: o.fields,
        time: loop.t,
        detail: o.detail,
        seed: o.seed,
        grain: o.grain,
        // The screen's cell in buffer px (a cell under MIN_CELL CSS px draws as MIN_CELL, as fields.halftone's), its
        // ground read off the ramp now, so it follows a palette change like every other colour.
        screen: o.halftone && screenShown
            ? { cell: Math.max(MIN_CELL, o.halftone.cell) * size.dpr, angle: (o.halftone.angle * Math.PI) / 180, ground: rampAt(ramp, o.halftone.ground), slots: slotWeights(o.halftone.slots) }
            : null,
        inkOn,
        up: o.up,
        tilt: o.tilt ? tiltTurn(surfaceFixed ? [0, 0] : tiltNow()) : null,
        ...(pointerFault ? { faultPointer: pointer.at() } : {}),
        ...(host ? { quality: hostQuality } : {}),
        camera,
        ...(hazeFault && !host && paintedCamera.kind === "perspective" ? { faultCamera: cameraMatrices(paintedCamera, size.w / size.h) } : {}),
        air: o.air && airSet ? airSet : o.air,
    });
    // Builds every program the host's first draw uses, in the order the draw does (`prepare`).
    const buildFirst = (camera) => {
        if (camera)
            checkPerspectiveUse(o.fields, o.lights, o.tilt);
        for (const r of runs)
            r.rt.build?.(sheet);
        if (camera)
            (derive ??= createDerive(gl, float)).build(sheet, o.materials);
        shade.build(shadeInput(hostOutput, host.framebuffer, { x: size.x, y: size.y }, camera));
    };
    // A probe pass (probe.ts, shade.ts `Shade.probe`): the shade pass's own program text with main() swapped, the same
    // defines, no camera (a probe reads no ray), drawn into a float target of its own.
    // The ocean is the field whose shade chunk defines PK_OCEAN (shade.ts's no-floor guard reads the same).
    const canProbeWater = () => float && o.fields.some((f) => /#define PK_OCEAN\b/.test(f.shade?.glsl ?? ""));
    const probeRun = (kind, input, n, rows, uniforms) => shade.probe(kind, { ...shadeInput("display", null, undefined, null), ...(uniforms.t !== undefined ? { time: uniforms.t } : {}) }, input, n, rows, uniforms);
    // Reduced motion: after a live frame, rest once every field has settled (a field without `settled` after one frame).
    // Host mode reads no `prefers-reduced-motion`: the host draws the settle frame itself (`HostPainter.settle`).
    const reduced = canvas ? matchMedia("(prefers-reduced-motion: reduce)") : null;
    // Read once here, then kept by the change event. Reading `reduced.matches` again (each live frame) updates the
    // list's cached value, and on a page with any stylesheet media query (a `prefers-color-scheme` block is enough)
    // Chromium then sends no change event for it, so a switch on mid-run went unseen.
    let reducedOn = reduced?.matches ?? false;
    const restsWhenReduced = env.fault !== "ignores-reduced";
    const frame = (t, dt) => {
        // Pixel-ratio changes that come with no event (devtools emulation) are caught by the next live frame.
        if ((window.devicePixelRatio || 1) !== size.raw)
            resize(false);
        pointer.advance(t, dt);
        tilt.advance(t, dt);
        drawFields(t, dt);
        shadeNow();
        frames++;
    };
    // Host mode: the host's clock in place of the frame loop. The host draws (`draw(t)`), and nothing draws between its
    // draws. A change the frame loop would show at once (a light, the palette, the grain) waits for the host's next draw;
    // a change that makes fields again (`set` with fields, a seed or the detail, a field's own request: the loop's
    // `refresh`) replays them from the seed at that draw, as a frozen standalone page does. The hook's `setTime(t)` is a
    // host draw at t with the last host draw's camera (`hookDraw`).
    let hostT = 0;
    let lastTick = 0;
    let replayNext = false;
    const hostLoop = () => ({
        get t() {
            return hostT;
        },
        frozen: true,
        start() { },
        stop() { },
        freeze: (t) => hookDraw(t),
        settle: (t) => hookDraw(t),
        refresh() {
            replayNext = true;
        },
        redraw() { },
        motion: () => "still",
        dispose() { },
    });
    const loop = host ? hostLoop() : createLoop({
        rest: () => restsWhenReduced && reducedOn && runs.every((r) => r.rt.settled?.() ?? true),
        frame,
        replay(t) {
            // Fields that keep state start again from their seed and step in fixed 1/60 s ticks up to t.
            // A page with no stateful field steps no ticks: each of its frames depends on t alone, so one draw at t is it.
            pointer.replay(t);
            tilt.replay(t);
            runs = runs.map((r, i) => (stateful(r) ? (r.rt.dispose(), initField(r.field, i)) : r));
            const n = Math.round(t / STEP);
            if (runs.some(stateful))
                for (let k = 1; k < n; k++)
                    drawFields(k * STEP, STEP, stateful);
            drawFields(t, n > 0 ? STEP : 0);
            shadeNow();
            frames++;
        },
        forward(from, t) {
            // The ticks `replay(t)` would run after those `replay(from)` ran: every frozen change of field state (detail,
            // size, palette hooks, `set`) refreshes through `replay`, so the fields are at `from`'s tick.
            pointer.replay(t);
            tilt.replay(t);
            const n = Math.round(t / STEP);
            if (runs.some(stateful))
                for (let k = Math.round(from / STEP) + 1; k < n; k++)
                    drawFields(k * STEP, STEP, stateful);
            drawFields(t, n > 0 ? STEP : 0);
            shadeNow();
            frames++;
        },
        redraw() {
            shadeNow();
            frames++;
        },
        onError: (e) => console.error(e),
    }, { pauseHidden: env.fault !== "runs-hidden" });
    /** Host mode's output: the host's choice, else linear light into a float target and the display finish into any other. */
    const hostOutput = host ? (host.output ?? (host.float ? "linear" : "display")) : "display";
    /**
     * One host draw at the host's time `t` (host.ts `hostClock`). `host.rect`, `host.dpr` and `host.framebuffer` are read
     * now: a new size makes a new sheet and resizes the fields, which keep their state, as on a live standalone resize.
     * Forward, stateful fields step every tick from the last drawn one to round(t / STEP), with no catch-up cap, and the
     * pointer and the tilt step on from where they are (along a set pointer path tick by tick, pointer.ts `stepTo`). Backward (or after a change that makes fields again), stateful
     * fields start again from the seed and step every tick to there, and the pointer and the tilt replay from rest: the
     * frame a fresh painter's `draw(t)` gives. `d.quality` (Task 20) is clamped to 0..1, default 1 (`qualityOf`);
     * `d.camera` (Task 22) is taken into the sheet's frame and checked first (camera.ts `sheetCamera`, then the
     * perspective camera's refusals), so a refused draw draws nothing; unset, the draw is ortho.
     */
    function hostDraw(t, d) {
        const camera = d?.camera == null ? null : sheetCamera(d.camera);
        if (camera)
            checkPerspectiveUse(o.fields, o.lights, o.tilt);
        hosted(() => hostDrawNow(t, d, camera));
    }
    /**
     * The hook's own draw in host mode (`setTime`, through the host loop's `freeze`; its `settle` too): a host draw at `t` with the last host draw's camera and model (`hostCamera`), so a reading after it (a
     * law, a linear read) is of the view the host asked for, not another one. Its quality is 1 (a hook draw gives none,
     * Task 20's rule). Before any host draw with a camera it is ortho. The camera's refusals run again first, as the
     * painter's parts may have changed since that draw (`Painter.set`, `setLight`), so a refused hook draw draws nothing.
     */
    function hookDraw(t) {
        const camera = hostCamera;
        if (camera)
            checkPerspectiveUse(o.fields, o.lights, o.tilt);
        hosted(() => hostDrawNow(t, undefined, camera));
    }
    function hostDrawNow(t, d, camera) {
        if (disposed)
            throw new Error("paint-kit: draw() on a disposed painter");
        hostQuality = qualityOf(d?.quality);
        hostCamera = camera;
        const step = hostClock(replayNext ? 0 : lastTick, t);
        const replay = replayNext || step.replay;
        const from = replay ? 0 : step.from;
        resize(false);
        if (replay) {
            pointer.replay(t);
            tilt.replay(t);
            runs = runs.map((r, i) => (stateful(r) ? (r.rt.dispose(), initField(r.field, i)) : r));
        }
        else if (step.to > from) {
            pointer.stepTo(t);
            tilt.stepTo(t);
        }
        hostT = t;
        // The fault 'host-capped-step' leaves a forward draw's last field draw alone to step the fields, which a field's own
        // tick clock caps at MAX_CATCHUP ticks, as on a live frame (a replay still steps every tick).
        if ((replay || env.fault !== "host-capped-step") && runs.some(stateful))
            for (let k = from + 1; k < step.to; k++)
                drawFields(k * STEP, STEP, stateful);
        drawFields(t, step.to > from ? STEP : 0);
        lastTick = step.to;
        replayNext = false;
        // The one draw into the host's framebuffer. Display output replaces what is there (the baseline's blending off);
        // linear output lays its premultiplied light over it (ONE, ONE_MINUS_SRC_ALPHA: the premultiplied "over"), so bare
        // ground (alpha 0) leaves the target's own content and a ground shadow (black at the share of light it takes)
        // darkens it. The field passes and the sheet before it keep the blending they set themselves.
        // After the draw, the switch and the function go back to the baseline's (off; ONE, ZERO), so no later pass in the
        // same call inherits them; the equation stays the baseline's FUNC_ADD throughout. The fault 'host-linear-unblended'
        // leaves linear output's blending off, so the draw replaces the host's view.
        const hgl = host.gl;
        const blends = hostOutput === "linear" && env.fault !== "host-linear-unblended";
        if (blends) {
            hgl.enable(hgl.BLEND);
            hgl.blendFunc(hgl.ONE, hgl.ONE_MINUS_SRC_ALPHA);
        }
        shadeNow(hostOutput, host.framebuffer, { x: size.x, y: size.y });
        if (blends) {
            hgl.disable(hgl.BLEND);
            hgl.blendFunc(hgl.ONE, hgl.ZERO);
        }
        frames++;
    }
    // The test fault 'host-own-loop': host mode runs a frame loop of its own as well, drawing on its own clock.
    const ownLoop = host && env.fault === "host-own-loop" ? createLoop({ frame: (t) => hostDraw(t), replay: (t) => hostDraw(t), redraw() { }, onError: (e) => console.error(e) }) : null;
    /**
     * The page's settle time: the largest `settleTicks` of the fields it runs now, in seconds. Stateless fields count
     * too: a timeline field (a frame from t alone) declares where its picture holds.
     */
    const countsSettle = (r) => env.fault !== "stateless-settle-ignored" || stateful(r);
    const tickOff = env.fault === "settle-tick-off" ? 1 : 0;
    const settleTime = () => Math.max(0, Math.max(0, ...runs.map((r) => (countsSettle(r) ? (r.rt.settleTicks ?? 0) : 0))) - tickOff) * STEP;
    /**
     * Reduced motion with a settle time: rest on the frame `setTime` gives there. Stateful fields replay to it once;
     * stateless ones draw once at it, stepping no ticks. `fresh` false (reduced motion switched on mid-run) on a page
     * with a stateful field: a clock already at or past the settle time stops where it is, because live ticks run in
     * fixed steps and the live frame already is `setTime(t)`'s; a replay from tick 0 would cost every tick up to now
     * in one task. A page with no stateful field settles at the settle time even then: one draw, and its frame there
     * is the held one (a timeline field may have moved on past it). `fresh` true (start, or a re-init through `set`):
     * the fields are at tick 0, so they settle at the settle time. A frozen clock stays where it is; pages with no
     * settle time keep the live path, which rests after one frame.
     */
    const settleIfReduced = (fresh) => {
        const at = settleTime();
        if (!restsWhenReduced || !reducedOn || loop.frozen || at <= 0)
            return false;
        if (!fresh && loop.t >= at && runs.some(stateful))
            loop.stop();
        else
            loop.settle(at);
        return true;
    };
    // Motion allowed again: go on from where the clock rested (a frozen clock stays frozen). Reduced motion switched
    // on: settle at once, as paint() does at start.
    const onReducedChange = () => {
        reducedOn = reduced?.matches ?? false;
        if (!reducedOn)
            loop.start();
        else
            settleIfReduced(false);
    };
    reduced?.addEventListener("change", onReducedChange);
    /**
     * After a new palette is read: fields that build from the palette (the halftone's function source) build again.
     * True when any did, so the sheet must be drawn again, not only re-shaded.
     */
    const callsPaletteHooks = env.fault !== "stale-picture";
    const paletteFields = () => {
        const hooked = callsPaletteHooks ? runs.filter((r) => r.rt.palette) : [];
        for (const r of hooked)
            r.rt.palette();
        return hooked.length > 0;
    };
    // A palette change can come from the page (a colour-scheme switch) between the host's draws, and a field's palette
    // hook may upload (fields.halftone's picture): in host mode it runs inside the save, baseline and restore too.
    const onPalette = () => hosted(paletteNow);
    const paletteNow = () => {
        if (!followsPalette)
            return;
        try {
            ramp = o.palette.read();
        }
        catch (e) {
            console.error(e);
            return;
        }
        resolveLights();
        if (toneFollows)
            resolveMaterials();
        if (paletteFields())
            loop.refresh();
        else
            loop.redraw();
    };
    let unwatch = followsPalette ? o.palette.watch(onPalette) : () => { };
    /** Re-measures; on a new size, makes a new sheet and (unless `draw` is false) draws it. */
    function resize(draw = true) {
        const next = measure();
        size.raw = next.raw;
        // A host's rect may move and keep its size: the shade pass then draws at the new corner on the same sheet.
        size.x = next.x;
        size.y = next.y;
        if (next.w === size.w && next.h === size.h && next.sw === size.sw && next.sh === size.sh && (host === null || next.dpr === size.dpr))
            return;
        size = next;
        applySize();
        sheet.dispose();
        sheet = makeSheet();
        for (const r of runs)
            r.rt.resize(size.sw, size.sh);
        if (draw)
            loop.refresh();
    }
    const unwatchSize = mount.watch(() => resize());
    // After context loss the painter is the fallback's: GL calls would only fail.
    let fallback = null;
    const stopAll = () => {
        disposed = true;
        loop.dispose();
        ownLoop?.dispose();
        reduced?.removeEventListener("change", onReducedChange);
        unwatchSize();
        unlisten();
        unwatch();
        canvas?.removeEventListener("webglcontextlost", onLost);
    };
    function onLost() {
        stopAll();
        // Fields give back what they changed outside the canvas (the text field's hidden HTML text). Their GL deletes
        // on a lost context do nothing.
        disposeRuns();
        fallback = enterFallback(canvas, fallbackInput());
    }
    // Host mode installs no context-lost handler: the context is the host's, and so is what to do when it goes.
    if (fallbackOn && canvas)
        canvas.addEventListener("webglcontextlost", onLost);
    // Read once, while the context is live: the limit is the context's and does not change (a lost context reads null).
    const maxTextureSize = gl.getParameter(gl.MAX_TEXTURE_SIZE);
    /** While a check holds the page (`PaintHook.hold`), the page's own `Painter.set` does nothing: only the hook changes the paint. */
    let held = false;
    const painter = {
        maxTextureSize,
        set(p) {
            if (!held)
                apply(p);
        },
        dispose() {
            if (fallback)
                return fallback.dispose();
            stopAll();
            disposeRuns();
            sheet.dispose();
            shade.dispose();
            derive?.dispose();
            if (window.__paint === hook)
                delete window.__paint;
        },
    };
    /** `Painter.set` itself, which the hook's setters call whether or not the page is held. */
    const apply = (p) => {
        if (fallback)
            return;
        const prev = o;
        // `finish` merges into the one in force: a set that names only the grain (setGrain) keeps the screen.
        const next = resolve({ ...prev, ...p, finish: { grain: prev.grain, halftone: prev.halftone, ...p.finish } }, undefined, opts.pointer?.ease, faultSky);
        hostOrtho(next.camera);
        // Every refusal comes before the painter takes the new options: a refused set leaves it drawing as it was.
        checkPointerSurface(host !== null, mount.surface, next.lights, next.tilt);
        checkFieldSurface(host !== null, mount.surface, next.fields);
        o = next;
        if (p.camera !== undefined && !hookCamera)
            paintedCamera = o.camera;
        dial();
        const paletteNew = followsPalette && p.palette !== undefined && p.palette !== prev.palette;
        if (paletteNew) {
            unwatch();
            unwatch = o.palette.watch(onPalette);
            ramp = o.palette.read();
        }
        resolveLights();
        // New materials resolve against the ramp as it is; a new palette re-resolves the kept ones (not under the fault).
        if (p.materials !== undefined || (paletteNew && toneFollows))
            resolveMaterials();
        const sheetStale = p.fields !== undefined || (p.seed !== undefined && p.seed !== prev.seed);
        // Fields made again below build from the new palette at init; fields kept build from it here.
        const rebuilt = !sheetStale && paletteNew && paletteFields();
        if (sheetStale) {
            disposeRuns();
            sheet.dispose();
            sheet = makeSheet();
            runs = o.fields.map(initField);
        }
        if (p.detail !== undefined)
            for (const r of runs)
                r.ctx.detail = o.detail;
        if (p.sheetScale !== undefined && p.sheetScale !== prev.sheetScale)
            resize();
        // A re-init starts the fields again from tick 0: under reduced motion, settle them again (the settle time
        // comes from the new fields).
        if (sheetStale && settleIfReduced(true))
            return;
        if (sheetStale || rebuilt || p.detail !== undefined)
            loop.refresh();
        else
            loop.redraw();
    };
    /**
     * Host mode: a box of the host's target, (bx, by) bw x bh in buffer px from the rect's bottom-left corner, in GL row
     * order (bottom up). Float when the target is float, else 8-bit. Runs inside the host's save and restore (a guarded
     * member), which binds the read framebuffer back. A read that would give zeros silently throws by name instead: a
     * multisampled framebuffer (`HOST_READ_MULTISAMPLED`), or any GL error the read raises (`HOST_READ_FAILED`). A GL error the
     * host left pending before the call is reported the same way: GL does not say which call raised an error.
     */
    const readHostBox = (bx, by, bw, bh) => {
        const h = host;
        const data = h.float ? new Float32Array(bw * bh * 4) : new Uint8Array(bw * bh * 4);
        gl.bindFramebuffer(gl.FRAMEBUFFER, h.framebuffer);
        if (gl.getParameter(gl.SAMPLES) > 0)
            throw new Error(HOST_READ_MULTISAMPLED);
        gl.readPixels(size.x + bx, size.y + by, bw, bh, gl.RGBA, h.float ? gl.FLOAT : gl.UNSIGNED_BYTE, data);
        const error = gl.getError();
        if (error !== gl.NO_ERROR)
            throw new Error(`${HOST_READ_FAILED} (0x${error.toString(16)})`);
        return data;
    };
    const hideInk = (s) => (inkOn ? s : { ...s, ink: s.ink.map(() => 0) });
    const engine = {
        setTime: (t) => loop.freeze(t),
        time: () => loop.t,
        setPointerPath(path) {
            const canvasPath = path ? mount.toCanvas(path) : null;
            pointer.setPath(canvasPath);
            tilt.setPath(canvasPath);
            if (loop.frozen)
                loop.refresh();
        },
        setTilt(deg) {
            if (!o.tilt)
                throw new Error("__paint.setTilt: this page has no tilt option (PaintOptions.tilt)");
            if (deg !== null && !(Array.isArray(deg) && deg.length === 2 && deg.every((v) => Number.isFinite(v) && Math.abs(v) <= 89)))
                throw new RangeError(`__paint.setTilt: a tilt is [degrees, degrees], each from -89 to 89, or null; got ${JSON.stringify(deg)}`);
            tilt.hold(deg);
            loop.redraw();
        },
        tilt: tiltNow,
        tiltOptions: () => o.tilt,
        up: () => o.up,
        air: () => o.air,
        unbounded: () => fieldChunks(o.fields).some((g) => g.includes("#define PK_FIELD_UNBOUNDED")),
        setAir(a) {
            if (!o.air)
                return false;
            airSet = a === null ? null : checkAir(a);
            loop.redraw();
            return true;
        },
        // In host mode the host owns the camera (HostDraw.camera). camera() is ortho while no host camera is in force (no host
        // draw has passed one, or the last passed none: that frame is the standalone ortho picture), and throws while one
        // is (a host's matrices are not a Camera). setCamera always throws. Both before any GL.
        camera: () => {
            if (host && hostCamera)
                throw new Error(HOST_CAMERA_READ);
            return host ? { kind: "ortho" } : o.camera;
        },
        // Through Painter.set, so a refused camera leaves the painter drawing as it was.
        setCamera: (c) => {
            if (host)
                throw new Error(HOST_CAMERA_SET);
            hookCamera = true;
            try {
                apply({ camera: c ?? declaredCamera });
            }
            finally {
                hookCamera = false;
            }
        },
        // The sky's resolved data (lights/sun.ts skyData): the lights' uniforms as drawn now, no GL.
        sky: () => skyData(o.lights, drawnLights(), o.up),
        lights: () => o.lights,
        hold: (on) => void (held = on),
        setLights: (lights) => apply({ lights }),
        setDetail: (detail) => apply({ detail }),
        detail: () => o.detail,
        setInk(on, source) {
            if (source === undefined)
                inkOn = on;
            else {
                inkShown[source] = on;
                // The fields again at the current time, stepping nothing (dt 0), so the sheet holds only the ink shown.
                if (!fallback && !disposed)
                    drawFields(loop.t, 0);
            }
            loop.redraw();
        },
        // The nofinish fault draws no finish, so no grain, whatever the page declares.
        grain: () => (env.fault === "nofinish" ? 0 : o.grain),
        setGrain: (grain) => apply({ finish: { grain } }),
        screen: () => o.halftone !== null && screenShown,
        setScreen(on) {
            screenShown = on;
            loop.redraw();
        },
        paletteChanged: onPalette,
        tokens: () => o.palette.tokens ?? null,
        readCanvas() {
            // Host mode: the rect of the host's target as the last draw left it (no draw here: a second draw of linear output
            // would lay its light over itself), as float when the target is float.
            if (host)
                return { w: size.w, h: size.h, data: readHostBox(0, 0, size.w, size.h) };
            // The drawing buffer is not preserved, so draw and read in the same task.
            shadeNow();
            const data = new Uint8Array(size.w * size.h * 4);
            gl.bindFramebuffer(gl.FRAMEBUFFER, null);
            gl.readPixels(0, 0, size.w, size.h, gl.RGBA, gl.UNSIGNED_BYTE, data);
            return { w: size.w, h: size.h, data };
        },
        surroundProbe(dirs, normals) {
            if (!float || !o.lights.some((l) => l.surround))
                return null;
            return surroundProbe(probeRun, dirs, normals);
        },
        waterProbe(points, t, foot) {
            if (!canProbeWater())
                return null;
            // Draw the fields at `t`, probe, then draw them at the time the paint had and redraw, so the visible frame is as it
            // was (the analytic sea reads its own `t`, but a field that keeps images drawn at the paint's time would not). probe.ts
            // checks the arguments first, so a bad call draws nothing.
            return waterProbe(probeRun, points, t, foot, (at, f) => {
                const was = loop.t;
                drawFields(at, 0);
                try {
                    return f();
                }
                finally {
                    drawFields(was, 0);
                    loop.redraw();
                }
            });
        },
        waterProbeRows(rows) {
            if (!canProbeWater())
                return null;
            // As waterProbe, with one field draw per run of rows at one time and one put-back and redraw at the end.
            return waterProbeRows(probeRun, rows, (ts, f) => {
                const was = loop.t;
                try {
                    return ts.map((at, k) => {
                        drawFields(at, 0);
                        return f(k);
                    });
                }
                finally {
                    drawFields(was, 0);
                    loop.redraw();
                }
            });
        },
        setReduced(on) {
            reducedModel = on;
            loop.redraw();
        },
        setAlbedoView(on) {
            albedoView = on;
            loop.redraw();
        },
        exportMaps(width, heightArg, opts) {
            const height = heightArg ?? width; // one number is a square
            // Checked before any draw: a size, a material three.js cannot show, a field that cannot repeat (export.ts).
            checkExport(width, o.materials, o.fields, o.exportRepeat, height);
            if (!float)
                throw new Error(EXPORT_NEEDS_FLOAT);
            // The ortho sheet at the export's own resolution: the fields draw into a temporary `width` x `height` sheet (never an
            // upsample of the view's), shaded over its whole 0..1. The caller sizes it at the view's aspect (export-write.ts `exportDims`),
            // so a view that is not square is not squeezed. One float target, drawn and read three times (albedo, normal, roughness). The view's sheet and the fields' size
            // are put back after, and the fields drawn into it again (as waterProbe does).
            const viewSheet = sheet;
            const viewSize = { ...fieldSize };
            const exportSheet = createSheet(gl, width, height, float, needsDir(), o.fields.some(writesRest), readsRest, needsParam());
            const was = gl.getParameter(gl.TEXTURE_BINDING_2D);
            const tex = gl.createTexture();
            gl.bindTexture(gl.TEXTURE_2D, tex);
            gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA32F, width, height);
            gl.bindTexture(gl.TEXTURE_2D, was);
            const fb = gl.createFramebuffer();
            gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
            gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
            try {
                Object.assign(fieldSize, { w: width, h: height, cssW: width / size.dpr });
                for (const r of runs)
                    r.rt.resize(width, height);
                sheet = exportSheet;
                const shift = opts?.shift ?? 0;
                for (const r of runs)
                    r.ctx.tileShift = shift === 0 ? undefined : [shift, shift];
                drawFields(loop.t, 0);
                const status = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
                if (status !== gl.FRAMEBUFFER_COMPLETE)
                    throw new Error(`paint-kit: the export's float target is not complete (status 0x${status.toString(16)})`);
                const [albedo, normal, rough] = [0, 1, 2].map((exportChannel) => {
                    shade.draw({ ...shadeInput("display", fb, undefined, null), target: fb, variant: o.exportRepeat ? "export-tiled" : "export", exportChannel, exportShift: shift, width, height });
                    const out = new Float32Array(width * height * 4);
                    gl.readPixels(0, 0, width, height, gl.RGBA, gl.FLOAT, out);
                    return out;
                });
                return { size: Math.min(width, height), width, height, albedo, normal, rough };
            }
            finally {
                gl.bindFramebuffer(gl.FRAMEBUFFER, null);
                gl.viewport(0, 0, size.w, size.h);
                gl.deleteFramebuffer(fb);
                gl.deleteTexture(tex);
                sheet = viewSheet;
                for (const r of runs)
                    r.ctx.tileShift = undefined;
                exportSheet.dispose();
                Object.assign(fieldSize, viewSize);
                for (const r of runs)
                    r.rt.resize(size.sw, size.sh);
                drawFields(loop.t, 0);
                loop.redraw();
            }
        },
        readLinear(x, y, w, h) {
            // Host mode with linear output into a float target: the target holds the linear light, so the read is the rect of
            // it as the last draw left it. Otherwise (standalone, display output, an RGBA8 target) the pass is drawn once in
            // linear output into a float target of paint-kit's own, which needs float render targets.
            const direct = host !== null && hostOutput === "linear" && host.float;
            if (!direct && !float)
                throw new Error(LINEAR_NEEDS_FLOAT);
            // The region in drawing-buffer px, cut to the buffer; GL rows run bottom up.
            const sx = size.w / size.cssW;
            const sy = size.h / size.cssH;
            const x0 = Math.max(0, Math.min(size.w, Math.round(x * sx)));
            const y0 = Math.max(0, Math.min(size.h, Math.round(y * sy)));
            const bw = Math.max(0, Math.min(size.w, Math.round((x + w) * sx)) - x0);
            const bh = Math.max(0, Math.min(size.h, Math.round((y + h) * sy)) - y0);
            const data = new Float32Array(bw * bh * 4);
            if (bw === 0 || bh === 0)
                return { w: bw, h: bh, data };
            const topDown = (rows) => {
                for (let r = 0; r < bh; r++)
                    data.set(rows.subarray((bh - 1 - r) * bw * 4, (bh - r) * bw * 4), r * bw * 4);
            };
            if (direct) {
                topDown(readHostBox(x0, size.h - y0 - bh, bw, bh));
                return { w: bw, h: bh, data };
            }
            // A float target of its own, the canvas's size. Its texture is made on the active unit, whose binding is put back
            // at once: the draw binds every texture it reads, as a display draw does.
            const was = gl.getParameter(gl.TEXTURE_BINDING_2D);
            const tex = gl.createTexture();
            gl.bindTexture(gl.TEXTURE_2D, tex);
            gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA16F, size.w, size.h);
            gl.bindTexture(gl.TEXTURE_2D, was);
            const fb = gl.createFramebuffer();
            gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
            gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
            try {
                // An incomplete target would fail the draw and the read as GL errors and return zeros, which reads as no light.
                const status = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
                if (status !== gl.FRAMEBUFFER_COMPLETE)
                    throw new Error(`${LINEAR_TARGET_INCOMPLETE} (status 0x${status.toString(16)})`);
                shadeNow("linear", fb);
                const rows = new Float32Array(bw * bh * 4);
                gl.readPixels(x0, size.h - y0 - bh, bw, bh, gl.RGBA, gl.FLOAT, rows);
                topDown(rows);
            }
            finally {
                // The display draw's own state: the canvas bound, its viewport. The target goes.
                gl.bindFramebuffer(gl.FRAMEBUFFER, null);
                gl.viewport(0, 0, size.w, size.h);
                gl.deleteFramebuffer(fb);
                gl.deleteTexture(tex);
            }
            return { w: bw, h: bh, data };
        },
        slopeMoments(level) {
            // The opt-in slope moments' image at one mip level, as derive.ts left it (null when none is allocated). It is read
            // through a framebuffer of its own on that level, RGBA float; the moments target's own framebuffer is left alone.
            const t = derive?.moments();
            if (!t)
                return null;
            const w = Math.max(1, t.w >> level);
            const h = Math.max(1, t.h >> level);
            const fbo = gl.createFramebuffer();
            gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
            gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t.tex, level);
            const data = new Float32Array(w * h * 4);
            gl.readPixels(0, 0, w, h, gl.RGBA, gl.FLOAT, data);
            gl.bindFramebuffer(gl.FRAMEBUFFER, null);
            gl.deleteFramebuffer(fbo);
            return { w, h, data };
        },
        // While the ink is hidden the hook reads it as 0, as the shade pass sees it.
        sheetGrid: (n) => hideInk(sheet.readGrid(n)),
        sheetRegion(x, y, w, h) {
            const sx = size.sw / size.cssW;
            const sy = size.sh / size.cssH;
            return hideInk(sheet.readRegion(x * sx, y * sy, w * sx, h * sy));
        },
        laws: () => lawsOf(o.materials, o.lights, loop.t),
        fields: () => o.fields,
        fieldReports: (n) => o.fields.map((f) => fieldReport(f, loop.t, n, { w: size.sw, h: size.sh })),
        materials: () => o.materials,
        // The hook's setMaterial and setField. A new material redraws (a frozen page redraws its frame).
        setMaterials: (materials) => apply({ materials }),
        setFields(fields) {
            if (fallback)
                return;
            assertAbsorbMetres(o.materials, fields);
            assertGlintOcean(o.materials, fields);
            checkFieldSurface(host !== null, mount.surface, fields);
            checkCameraUse(o.camera, fields, o.lights, o.tilt);
            // A list whose fields write other channels needs another sheet: Painter.set makes every field again on one.
            if (fields.length !== o.fields.length || fields.some((f, i) => f.writes.join() !== o.fields[i].writes.join()))
                return apply({ fields });
            // Otherwise only the fields that changed are made again (a fresh init, as on first paint); the others keep their
            // state, so a text field does not read the page's HTML again (the relight check hides that text before a law).
            // This path skips `resolve` and `check`: they read no field, so the fields alone change.
            o = { ...o, fields };
            runs = runs.map((r, i) => (r.field === fields[i] ? r : (r.rt.dispose(), initField(fields[i], i))));
            // As Painter.set after a re-init: under reduced motion settle again; otherwise redraw at the current time (a frozen
            // page replays to it).
            if (!settleIfReduced(true))
                loop.refresh();
        },
        motion: () => loop.motion(),
        info: () => ({ frames, dpr: size.dpr, webgl: true, sheetW: size.sw, sheetH: size.sh, compiles: shade.compiles(), settle: settleTime(), output: hostOutput, prep: { fieldDraws, derives: derive?.counts.derives ?? 0, mipGens: derive?.counts.mipGens ?? 0, moments: derive?.counts.moments ?? 0 } }),
    };
    // Host mode: every member of the painter, and every member of the hook's engine handle that issues GL (all but
    // NO_GL), runs between a save of the host's GL state, paint-kit's baseline and the restore, as `draw` does, so no
    // call through either leaves the host's state changed.
    if (host) {
        guardMembers(painter);
        guardMembers(engine, NO_GL);
    }
    const hook = installHook(engine);
    // Host mode draws nothing until the host's first draw: no first frame, no ?t= freeze (the host owns the clock).
    if (host) {
        ownLoop?.start();
        hook.ready = true;
        if (first) {
            try {
                buildFirst(first.camera);
            }
            catch (e) {
                painter.dispose();
                throw e;
            }
        }
        return {
            ...painter,
            draw: hostDraw,
            get settle() {
                return settleTime();
            },
        };
    }
    // The first frame fails the same way on both paths: paint() takes itself down and throws, so the page gets
    // one error and no loop that would log it again every frame.
    // Reduced motion with fields that grow to a settle time rests on that frame (settleIfReduced).
    let settled = false;
    try {
        if (env.startT !== null)
            loop.freeze(env.startT);
        else if (!(settled = settleIfReduced(true)))
            frame(0, 0);
    }
    catch (e) {
        painter.dispose();
        throw e;
    }
    if (env.startT === null && !settled)
        loop.start();
    hook.ready = true;
    return painter;
}
