// The shade pass: sheet -> normals -> material -> lights -> colour -> finish, drawn to the canvas.
// The active materials and lights are stitched into one fragment shader. It recompiles only when the list
// (ids, slots and GLSL) changes; light and material settings are uniforms.
import { GLSL_FINISH, GLSL_LINEAR_OUT, NOFINISH_DEFINE } from "./finish.ts";
import { HEADER, VS_FULLSCREEN, bindTexture, locations, program, quad, setUniform } from "./gl.ts";
import { GLSL_ABSORB } from "./glsl/absorb.ts";
import { GLSL_SEA_GLINT_NONE, glslSeaGlint } from "./glsl/ocean.ts";
import { GLSL_AIR } from "./glsl/air.ts";
import { GLSL_CAMERA } from "./glsl/camera.ts";
import { GLSL_FOOTPRINT } from "./glsl/footprint.ts";
import { GLSL_SHEET_SAMPLE } from "./glsl/sample.ts";
import { GLSL_FILM } from "./glsl/film.ts";
import { GLSL_FRESNEL, f0OfIor } from "./glsl/fresnel.ts";
import { GLSL_GOBO } from "./glsl/gobo.ts";
import { GLSL_GRATING } from "./glsl/grating.ts";
import { GLSL_HASH, GLSL_NOISE, GLSL_FBM, GLSL_TILE_NOISE } from "./glsl/noise.ts";
import { GLSL_SPECTRUM } from "./glsl/spectrum.ts";
import { GLSL_OKLAB, type Ramp, type Vec3 } from "./palette.ts";
import { GLSL_SHEET_CODEC, sheetDefines, type Sheet } from "./sheet.ts";
import type { Camera, Field, Light, Material, Uniforms } from "./types.ts";

/**
 * What materials and lights see. `q` is the position in short-side units, centred (no stretch at any aspect);
 * `n` the unit normal from the sheet's height (height is in short-side units too); `view` points at the viewer: +z.
 * On a page that tilts (`PaintOptions.tilt`) the material's normal and the groove direction its highlight reads are
 * turned by the tilt (`uTilt`, pointer.ts `tiltTurn`) after the material and before the lights: the card turns under
 * a fixed eye and fixed lights. `q`, `rest` and the sheet do not move.
 * `rest` is where this point of the surface sat on the flat sheet, in the same units as `q` (`restUv` as a uv):
 * `q` itself on a page whose fields do not move the surface. Materials draw their texture (fibres, pulp, dye,
 * brushing) at `rest`, so it moves with the surface; lights use `q` and `n`, the moved surface.
 * Under a perspective camera (PK_CAMERA, `PaintOptions.camera`) the pixel shades the point where its ray meets the
 * sheet's plane: `uv`, `q` and every sheet read are that point's, `view` is the ray's reverse (unit, toward the eye), and
 * three more members say what the ray met (glsl/camera.ts `pkCameraHit`): `dist`, the distance from the eye; `foot`,
 * the pixel's footprint on the plane along the screen's x and y; `sky`, 1 where the ray misses the plane (and 0 where it
 * hits). Under the ortho camera those three do not exist. `px` is the pixel's position on the screen under either.
 */
/**
 * Ink's head-on reflectance (Phase 4 Task 32, ruling 5): an interface from air into index 1.5, pkF0(1.5) = 0.04.
 * Builder, with its reason: a printing ink dries as pigment held in a clear binder (drying oils and resins, whose
 * indices sit near 1.5), and 1.5 is the kit's own clear dielectric (materials.film's "dielectric" base). No ink's own
 * measured index was read.
 */
export const INK_F0 = f0OfIor(1.5);
/** Ink's highlight: semi-gloss, the round lobe at this roughness (builder), on every material. */
export const INK_ROUGH = 0.5;
/**
 * The width of ink's highlight on the streaked lobe's scale, for ink on a streaked material: sqrt(2 / e) with e the round
 * lobe's exponent at INK_ROUGH, so both lobes have one slope sigma, 1 / sqrt(e) (lights/surround.ts).
 */
export const INK_WIDTH = Math.sqrt(2 / (8 + 120 * (1 - INK_ROUGH)));
/**
 * The least `aniso` that still picks the streaked lobe, whose two widths then differ by 0.02%: round to the eye, on the
 * streaked lobe's scale. materials.sheen with no streak and ink on a streaked material use it.
 */
export const ANISO_ROUND = 1e-4;
/**
 * Ink's mirror share (ruling 5): builder, 0.25. Why: a dried ink is semi-gloss, its surface roughened by its pigment
 * and the paper's fibres, so most of its surface reflectance scatters and a quarter is kept as a reflection; its width
 * is the ink's own lobe (printInk's rough 0.5, through the blur). At f0 0.04 head-on that is 1% of the surround, rising
 * by Schlick's curve toward grazing: a sheen on dark ink, never brighter than the paper beside it. It reflects only a
 * surround, so a page with none does not change.
 */
export const INK_MIRROR = 0.25;

/**
 * The roughness blur's pieces of `glslSurf` (Phase 4 Task 32; lights/surround.ts): MatOut's "blur" member, its 0 in
 * matBase, and ink's small mirror in printInk. shadeSource asks for them (`glslSurf(true)`) only where it defines
 * PK_SURROUND_BLUR (a surround and a material that blurs), so the two keys always agree.
 */
// "blur" 0..1 is the share of the surround's reflection read blurred over the highlight's own lobe ("rough", "aniso";
// lights/surround.ts, the roughness blur) rather than along the single mirror ray: 0 in matBase (water keeps its sharp
// reflection unless it is `soft`, which sets 1 and its own width, pkBlurVar), 1 for the glossy materials that set a mirror (sheen, foil, film), and printInk takes it toward 1 by the ink.
// "blurRough" (Phase 4 Task 33) is the blur's own width where it is 0 or above, read in place of "rough" by the round
// lobe (lights/surround.ts `pkSurroundBlur`); -1 in matBase, so every material that sets none blurs by its highlight's
// "rough" as before. Only paper's varnish sets it (materials/paper.ts, VARNISH_ROUGH): the varnish's reflection takes its
// own width while "rough" keeps shaping the key's highlight, so the key's look on the paper does not change.
// The sea's glint (Phase 4 Task 6, glsl/ocean.ts glslSeaGlint): "glint" is the owner's scale of the sea's own highlight
// lobe, 0 where a material has none, and "glitD" and "glitRate" the glitter's density and its cycles a second (density 0:
// no glitter). The fields exist only in a page that has a material with `glint` (PK_SEA_GLINT).
const matOut = (blur: boolean, glint: boolean): string =>
  "struct MatOut { vec3 albedo; float wrap; float spec; float rough; vec3 n; vec2 tdir; float aniso; vec3 transmit; float frost; vec4 grating; float diffract; vec4 film; float filmBase; float filmShare; float f0; float mirror;" +
  (glint ? " float glint; float glitD; float glitRate; float glitDrift;" : "") +
  (blur ? " float blur; float blurRough;" : "") +
  " };";
const BLUR_BASE = "#ifdef PK_SURROUND_BLUR\n  m.blur = 0.0;\n  m.blurRough = -1.0;\n#endif\n";
const BLUR_INK = /* glsl */ `#ifdef PK_SURROUND_BLUR
  // Ink's small mirror (INK_F0, INK_MIRROR): a dielectric binder's reflectance, a share of it mirrored, blurred by the
  // ink's own lobe. It reflects only a surround (PK_SURROUND_BLUR is defined on every surround page that prints ink).
  m.f0 = mix(m.f0, ${INK_F0.toFixed(6)}, k);
  m.mirror = mix(m.mirror, ${INK_MIRROR.toFixed(6)}, k);
  m.blur = mix(m.blur, 1.0, k);
#endif
`;

/** The surface chunk every page compiles, with the roughness blur's pieces when `blur` (above). */
export const glslSurf = (blur: boolean, glint = false): string => /* glsl */ `
// "dir" is the unit direction from the direction image (+x without one); "dirLen" its length as written, 0..1
// (1 without one): a field may grade it, as the twill marks weft with 0.6. "param" is the sheet's free 0..1 channel
// (0 where no field wrote it): each material gives it its own meaning.
struct Surf { vec2 uv; vec2 q; vec2 px; vec3 n; vec3 view; float height; float coverage; float ink; float slot; vec2 dir; float dirLen; vec2 rest; vec2 restUv; float param;
#ifdef PK_CAMERA
  float dist; vec2 foot; float sky;
#endif
};
// "n" is the normal the lights use: the sheet's ("s.n") plus any micro relief the material adds. "aniso" 0..1
// stretches the highlight along "tdir" (a unit direction in the sheet's plane): 0 is the round highlight.
// "transmit" is how much of the light reaching the sheet's back the material passes to the viewer, per channel (0
// for every opaque material); "frost" the radius, in short-side units, over which its frost spreads that light.
// "diffract" 0..1 is the share of the highlight a diffraction grating takes (materials.foil; 0 for every other
// material): there "tdir" runs along the grooves and "grating" holds the groove spacing in nm, the orders, and the
// pull amount and target toward the ramp (glsl/grating.ts). Read only on a page with a grating (PK_GRATING).
// "filmShare" 0..1 is the share of the highlight a thin film takes (materials.film; 0 for every other material): there
// "film" holds the thickness in nm, the film's index, and the pull amount and target, and "filmBase" is 0 for a
// dielectric base and 1 for a metal one (glsl/film.ts). Read only on a page with a film (PK_FILM).
// "f0" is the head-on reflectance of the material's surface, 0..1 (pkF0(ior) for an interface into index ior), and
// "mirror" 0..1 the share of that reflectance that mirrors the surround (the sky) by Schlick's curve (pkSchlick). The
// surround's light reads both from the turned normal and the view; 0 in matBase, so a material reflects nothing until it
// sets them.
${matOut(blur, glint)}
struct LightSum { vec3 diffuse; vec3 spec; };
#ifdef PK_EMIT
// Light a light gives off over the bare ground too, added after the coverage mix (Light.emits).
vec3 pkEmit = vec3(0.0); // not-colour: empty light sum
#endif
uniform float uTime, uDetail, uInkOn;
// The sky's direction in the sheet's frame (PaintOptions.up, unit length; default +z, the sheet lying flat under the
// sky). Set every draw.
uniform vec3 uUp; // not-colour: the sky's direction
#ifdef PK_TILT
// The tilt's rotation when the page tilts (pointer.ts tiltTurn): it turns the surface's normal and its grooves, in the
// room's frame (the sheet's: x right, y up, z toward the viewer); the eye and the lights stay.
uniform mat3 uTilt;
#endif
// Sheet size in texels and drawing-buffer size in px; declared here so lights can map page fractions to q.
uniform vec2 uSheetSize, uView;
// The fragment's position counts from the drawn rect's corner: every read of it in this pass goes through pkFrag(). A
// host draws into a rect of its target (Phase 4 host mode); standalone the rect's corner is (0, 0), which changes no value.
uniform vec2 uOrigin; // not-colour: the rect's corner in buffer px
vec2 pkFrag() { return gl_FragCoord.xy - uOrigin; }
uniform sampler2D uSheet;
// A material starts from this: its tone (a linear colour: the engine's materials pass their resolved "u_$_tone", a
// position on the ramp), no wrap, no gloss, fully rough, the sheet's normal. matBase(s) starts from the ground.
MatOut matBase(Surf s, vec3 tone) {
  MatOut m;
  m.albedo = tone;
  m.wrap = 0.0;
  m.spec = 0.0;
  m.rough = 1.0;
  m.n = s.n;
  m.tdir = s.dir;
  m.aniso = 0.0;
  m.transmit = vec3(0.0); // not-colour: opaque, passes no light from behind
  m.frost = 0.0;
  m.grating = vec4(0.0); // not-colour: no grating
  m.diffract = 0.0;
  m.film = vec4(0.0); // not-colour: no film
  m.filmBase = 0.0;
  m.filmShare = 0.0;
  m.f0 = 0.0;
  m.mirror = 0.0;
${glint ? "  m.glint = 0.0;\n  m.glitD = 0.0;\n  m.glitRate = 0.0;\n  m.glitDrift = 0.0;\n" : ""}${blur ? BLUR_BASE : ""}  return m;
}
MatOut matBase(Surf s) { return matBase(s, uGround); }
// The frost's spread: tap k of FROST_TAPS on a unit disc, the centre and then a golden-angle spiral of equal area
// per tap, so equal weights give an even disc. A light behind the sheet is read at s.q + frost x tap and averaged.
const int FROST_TAPS = 9;
vec2 frostTap(int k) {
  if (k == 0) return vec2(0.0);
  float a = float(k) * 2.39996323;
  return sqrt(float(k) / float(FROST_TAPS - 1)) * vec2(cos(a), sin(a));
}
// The highlight a light at unit direction "l" puts on the material, before the light's colour and level: m.spec
// times its lobe. Round (aniso 0): Blinn-Phong, the exponent from 8 (rough 1) to 128 (rough 0). Anisotropic: a
// Ward lobe whose width along the grain ("tdir" laid onto the surface) is rough x (1 + aniso) and across it
// rough x (1 - 0.9 aniso), so the highlight streaks along threads and brushed metal and sits where the surface
// faces halfway between the light and the eye; it moves when the light moves. None from behind the surface.
// "lightSpec" is the light's own "specular" prop (0..1, default 1), so every light that gives a highlight can
// switch it off through this one path (the relight check reads the highlight alone that way).
${glint ? "float pkSeaGlint(MatOut m, vec3 n, vec3 l, vec3 view, float lightSpec); // the sea's lobe, glsl/ocean.ts\n" : ""}float specLobe(MatOut m, vec3 n, vec3 l, vec3 view, float lightSpec) {
${glint ? "  if (m.glint > 0.0) return pkSeaGlint(m, n, l, view, lightSpec);\n" : ""}  vec3 hv = normalize(l + view);
  float k = m.spec * lightSpec;
  if (m.aniso <= 0.0) return k * pow(max(dot(n, hv), 0.0), mix(8.0, 128.0, 1.0 - m.rough)) * step(0.0, dot(n, l));
  vec3 g = vec3(m.tdir, 0.0); // not-colour: the grain in the sheet's plane
#ifdef PK_TILT
  g = uTilt * g; // the grain turns with the card
#endif
  vec3 t = normalize(g - n * dot(g, n) + 1e-6);
  vec3 b = cross(n, t);
  float hn = max(dot(hv, n), 1e-3);
  float ax = max(m.rough * (1.0 + m.aniso), 0.02);
  float ay = max(m.rough * (1.0 - 0.9 * m.aniso), 0.02);
  float ht = dot(hv, t) / ax;
  float hb = dot(hv, b) / ay;
  return k * exp(-(ht * ht + hb * hb) / (hn * hn)) * step(0.0, dot(n, l));
}
// The ink channel at a sheet position, 0 while the ink is hidden.
#ifdef PK_CAMERA
// Ink is a coverage: it averages over the footprint (glsl/sample.ts).
float inkAt(vec2 uv) { return clamp(sheetDecode(pkSheetRead(uSheet, uv)).z, 0.0, 1.0) * uInkOn; }
#else
float inkAt(vec2 uv) { return clamp(sheetDecode(texture(uSheet, uv)).z, 0.0, 1.0) * uInkOn; }
#endif
// Ink printed on a material, the last step of every material (there is no ink material): albedo moves to the
// palette ink by the ink channel, with a slight gloss. "fibre" is the material's fibre texture (-1..1; 0 for a
// material without fibres) and "flow" a unit direction along its fibres. As detail rises the ink follows them:
// its edge feathers outward up to 2 texels along the fibres (it never thins a stroke), and fibre ridges hold a
// little less ink than the hollows.
MatOut printInk(MatOut m, Surf s, float fibre, vec2 flow) {
  float k = s.ink;
  if (fibre != 0.0) k = max(k, 0.85 * inkAt(s.uv + flow * fibre * 2.0 * uDetail / uSheetSize));
  k *= 1.0 - 0.2 * uDetail * max(fibre, 0.0);
#ifdef PK_CAMERA
  // Under a perspective camera k is read filtered (s.ink and inkAt). Where the footprint resolves the ink (the read is at
  // level 0, magnified) k is one texel's coverage, as under the ortho camera, and the ink mixes exactly as the flat page
  // does, in OKLab (the owner's decision in Task 28 part F, a logged deviation from HO-1's linear-light wording). Where
  // the read is minified, k is a footprint's mean coverage, and a half-inked footprint's light is the mean of its paper's
  // and its ink's: the linear mix. The linear mix fades in by the trilinear level the read takes, 0 at level 0 to 1 at
  // level 1 and above (the level's own blend between those two mips). Both mixes are equal at k 0 and 1.
  float inkLin = clamp(pkSheetLod(uSheetSize), 0.0, 1.0);
  m.albedo = mix(mixOklab(m.albedo, uInk, k), mix(m.albedo, uInk, k), inkLin);
#else
  m.albedo = mixOklab(m.albedo, uInk, k);
#endif
  m.spec = mix(m.spec, 0.08, k);
  // Ink's highlight is its own, round and as wide, whatever it is printed on: on a streaked material the streak closes
  // and the width goes to ink's on that lobe's scale.
  bool streaked = m.aniso > 0.0;
  m.rough = mix(m.rough, streaked ? ${INK_WIDTH.toFixed(6)} : ${INK_ROUGH.toFixed(1)}, k);
  if (streaked) m.aniso = mix(m.aniso, ${ANISO_ROUND.toFixed(4)}, k);
${blur ? BLUR_INK : ""}  return m;
}
`;

/**
 * The shadow march (Phase 2 Task 7), shared by the shading pass and the relight check's shadow law (its geometric
 * oracle, `shadowOracle`, marches the same way on the CPU). From a surface point the march walks across the sheet
 * toward the light, `steps` samples evenly from `start` texels out to where the ray has risen to `top` (or to the
 * light's own run, a lamp's foot), and asks whether the sheet's height stands above the ray.
 * - `top` 0.0625 short-side units: the highest height the 8-bit sheet stores (sheet.ts, height keeps +-0.0625), so
 *   on every device nothing above the ray there can block it. On a float sheet a surface taller than that casts its
 *   shadow as if it ended there (a limit, named in REFERENCE.md).
 * - `start` 1.5 texels: the receiver's own texel and its neighbour are skipped, so a surface does not shadow itself
 *   through its own slope or its micro relief (fibres, threads) at one texel (builder's choice against shadow acne).
 * - `steps` 40: at a key 40 degrees up, a receiver at height 0 runs 0.075 short-side units, 1.1 px a step at 600 px
 *   (builder's choice; the steps grow under a grazing light).
 */
export const SHADOW_MARCH = { steps: 40, top: 0.0625, start: 1.5 } as const;

/**
 * Throws when more than one light casts a shadow (Phase 2: one shadow-casting light per page), naming the first two.
 * `paint()` and `Painter.set` check it before anything draws.
 */
export function assertOneShadow(lights: Pick<Light, "id" | "shadow">[]): void {
  const casters = lights.flatMap((l, i) => (l.shadow ? [`light ${i} (${l.id})`] : []));
  if (casters.length > 1) throw new Error(`paint-kit: at most one light casts a shadow, but ${casters[0]} and ${casters[1]} both have a shadow option`);
}

/**
 * Throws when more than one light is a surround (`Light.surround`: `lights.sky`), naming the first two, as
 * `assertOneShadow` does: the shade pass defines one `pkSurround`. `paint()` and `Painter.set` check it before anything draws.
 */
export function assertOneSurround(lights: Pick<Light, "id" | "surround">[]): void {
  const s = lights.flatMap((l, i) => (l.surround ? [`light ${i} (${l.id})`] : []));
  if (s.length > 1) throw new Error(`paint-kit: at most one surround lights a paint, but ${s[0]} and ${s[1]} are both surrounds`);
}

/**
 * GLSL for a page whose key has a bounce (PK_BOUNCE: `Light.bounce`, `lights.key`'s `bounce` option). The bounce is the
 * key's light after it leaves the ground: the ground below is lit by the key as squarely as `max(dot(l, up), 0)` (the
 * ground's normal is the world's up, `uUp`), returns it in its own colour (the page's ground token, ramp stop 0: the
 * palette's `uGround`, linear, set from the ramp at every draw, so it follows the tokens), and a face at normal n sees
 * the ground over the share `(1 - dot(n, up)) / 2` of its view (the view factor of an infinite plane from a face at
 * angle theta to its normal is (1 - cos theta) / 2), so a face along up sees none of it and a face turned straight down
 * all of it. `level` 0..1 scales it: the share of that light the ground returns. `colour` is the key's colour as drawn,
 * its level included, so a key at level 0 gives no bounce. The key's `bounce_$` returns it, and the shade pass adds it to
 * the diffuse sum outside the key's own shadow (`shadeSource`).
 * Test faults (paint.ts): `bounce-constant` drops the key's colour (and so its level) from the term; `bounce-white`
 * drops the ground's colour (a pale bounce in the key's colour); `bounce-even` gives every face the share 1/2, so a face
 * along up gets as much as one turned from it.
 */
const GLSL_BOUNCE = /* glsl */ `
#ifdef PK_BOUNCE
vec3 pkBounce(vec3 colour, float level, vec3 l, vec3 n) {
#ifdef PK_FAULT_BOUNCE_CONSTANT
  colour = vec3(1.0); // not-colour: the fault's unit light, with no key level in it
#endif
#ifdef PK_FAULT_BOUNCE_WHITE
  vec3 ground = vec3(1.0); // not-colour: the fault's bounce ignores the ground's colour
#else
  vec3 ground = uGround;
#endif
#ifdef PK_FAULT_BOUNCE_EVEN
  float face = 0.5;
#else
  float face = 0.5 * (1.0 - dot(n, uUp));
#endif
  return colour * ground * (level * max(dot(l, uUp), 0.0) * face);
}
#endif
`;

/**
 * Host mode's quality (Phase 4 Task 20, spec behaviour 11), compiled only in a host painter's shade source, which
 * defines PK_QUALITY (`shadeSource`'s `quality`); a standalone source never defines it, so every PK_QUALITY block is
 * inert there. `uQuality` is the host's per-draw `HostDraw.quality`, clamped to 0..1 (paint.ts); 1 when a draw gives
 * none. `pkQualityCount(full, least)` is a loop's count at this quality: the nearest whole number to `full * uQuality`
 * (half up), kept within `least` to `full`, so it is `full` at quality 1 and never more, even if a value past 1 reached
 * the uniform. The rule was chosen before any reading: nearest, not ceil (the brief's example), because ceil adds a
 * whole step for a hair over a whole count, so a count such as 40 x 0.3 would hang on float rounding.
 * It spends on fine structure only: the shadow march's samples (floor a quarter of SHADOW_MARCH.steps: 10 of 40) and
 * the water's ripples (glsl/water.ts GLSL_WATER, floor 0). Each spend is an inline `#ifdef PK_QUALITY` block in the
 * shared GLSL that calls `pkQualityCount`; each loop keeps its constant bound and leaves early.
 */
const GLSL_QUALITY = /* glsl */ `#ifdef PK_QUALITY
uniform float uQuality;
int pkQualityCount(int full, int least) { return clamp(int(float(full) * uQuality + 0.5), least, full); }
#endif
`;

/**
 * GLSL for a page whose light casts (PK_SHADOW). `shadowMarch` returns 1 where the light reaches the point and 0 in
 * full shadow. A soft edge: the penumbra is `soft` short-side units wide per unit of the blocker's height above the
 * receiver, centred on the hard edge, so a shadow softens with height. `pkShadowLost` is the casting light's diffuse
 * light the shadow took from this point; the bare ground reads it when the shadow reaches the ground.
 */
const GLSL_SHADOW = /* glsl */ `
#ifdef PK_SHADOW
const int SHADOW_STEPS = ${SHADOW_MARCH.steps};
const float SHADOW_TOP = ${SHADOW_MARCH.top.toFixed(4)};
const float SHADOW_START = ${SHADOW_MARCH.start.toFixed(1)};
vec3 pkShadowLost = vec3(0.0); // not-colour: empty light sum
#ifdef PK_FAULT_FILL_SHADOWED
// The test fault 'fill-shadowed': the casting light's visibility at this point, which the sky then multiplies into its fill.
float pkCastVis = 1.0;
#endif
float shadowHeight(vec2 uv) {
#ifdef PK_CAMERA
  // Under a perspective camera the sheet has mips (derive.ts): the march tests the surface as drawn, at level 0, the
  // texel the ortho path's nearest read gives (glsl/sample.ts pkSheetLevel0), never by a loop uv's implicit derivative.
#ifdef PK_FAULT_SHADOW_READS_INK
  return sheetDecode(pkSheetLevel0(uSheet, uv)).z;
#else
  return sheetDecode(pkSheetLevel0(uSheet, uv)).x;
#endif
#else
#ifdef PK_FAULT_SHADOW_READS_INK
  return sheetDecode(texture(uSheet, uv)).z;
#else
  return sheetDecode(texture(uSheet, uv)).x;
#endif
#endif
}
float shadowMarch(Surf s, vec4 ray, float soft) {
  vec3 l = ray.xyz;
#ifdef PK_FAULT_SHADOW_SAME_SIDE
  l.xy = -l.xy;
#endif
  float across = length(l.xy);
  if (across < 1e-5 || l.z <= 0.0) return 1.0;
  float rise = l.z / across;
  vec2 way = l.xy / across;
  float side = min(uSheetSize.x, uSheetSize.y);
  float start = SHADOW_START / side;
  float run = min((SHADOW_TOP - s.height) / rise, ray.w);
  if (run <= start) return 1.0;
  float v = 1.0;
#ifdef PK_QUALITY
  // Host mode's quality: steps samples, spread over the whole run (steps - 1 gaps), so a low quality coarsens the
  // march and the ray keeps its reach.
  int steps = pkQualityCount(SHADOW_STEPS, SHADOW_STEPS / 4);
#endif
  for (int k = 0; k < SHADOW_STEPS; k++) {
#ifdef PK_QUALITY
    if (k >= steps) break;
    float t = start + (run - start) * float(k) / float(steps - 1);
#else
    float t = start + (run - start) * float(k) / float(SHADOW_STEPS - 1);
#endif
    vec2 uv = (s.q + way * t) * side / uSheetSize + 0.5;
    if (any(lessThan(uv, vec2(0.0))) || any(greaterThan(uv, vec2(1.0)))) break;
    float h = shadowHeight(uv);
    float clear = s.height + t * rise - h;
    v = min(v, clamp(0.5 + clear / max(soft * (h - s.height) * rise, 1e-7), 0.0, 1.0));
  }
  return v;
}
#endif
`;

/**
 * `vec3 specColour(MatOut m, vec3 n, vec3 l, vec3 view, float lightSpec)`: the highlight a light at unit direction `l`
 * puts on the material, as a colour, before the light's own colour and level; every light that gives a highlight
 * calls it. Without a grating it is `specLobe` in every channel. On a page with a grating (`PK_GRATING`), where the
 * material sets `diffract`, that share of the highlight is the grating's colours (glsl/grating.ts `gratingSpec`) and
 * the rest the plain lobe (a direction of length 0, no grooves, gives the plain lobe alone). On a page with a film
 * (`PK_FILM`), where the material sets `filmShare`, that share of the highlight is the film's colours (glsl/film.ts
 * `filmSpec`) and the rest the plain lobe.
 */
const GLSL_SPEC_COLOUR = /* glsl */ `
vec3 specColour(MatOut m, vec3 n, vec3 l, vec3 view, float lightSpec) {
#ifdef PK_GRATING
  if (m.diffract > 0.0) return mix(vec3(specLobe(m, n, l, view, lightSpec)), gratingSpec(m, n, l, view, lightSpec), m.diffract);
#endif
#ifdef PK_FILM
  if (m.filmShare > 0.0) return mix(vec3(specLobe(m, n, l, view, lightSpec)), filmSpec(m, n, l, view, lightSpec), m.filmShare);
#endif
  return vec3(specLobe(m, n, l, view, lightSpec));
}
`;

/** The test fault 'reflect-painted' in main(), stitched in only with the roughness blur (as glslSurf's pieces, above). */
const REFLECT_PAINTED = /* glsl */ `#if defined(PK_SURROUND_BLUR) && defined(PK_FAULT_REFLECT_PAINTED)
  // The test fault 'reflect-painted' (lights/surround.ts): the blurred reflection, Fresnel-weighted by the material's
  // mirror share, added to the surface's colour after the tilt, so it stays with the surround's mirror at 0. The
  // surround's own reflection is left as it is.
  m.albedo = pkReflectPainted(s, m);
#endif
`;

/** Whether this pixel's ray meets the plane. The three planted faults read a light or a colour where it does not. */
const MEETS = /* glsl */ `
#if defined(PK_FAULT_SKY_ALBEDO) || defined(PK_FAULT_FILL_PAINTED) || defined(PK_FAULT_BACKLIGHT_GROUND_SPILL)
  bool meets = true;
#else
  bool meets = s.sky < 0.5;
#endif
`;

const mainHead = (blur: boolean) => /* glsl */ `
uniform sampler2D uDirTex;
uniform float uHasDir, uHasParam;
#ifdef PK_REST
uniform sampler2D uRestTex;
#endif
in vec2 vUv;
out vec4 o;
// Slopes by central difference over +-K texels: 1 on the float sheet, 3 on the 8-bit sheet, whose height
// steps would otherwise show as contour lines.
#ifdef PK_SHEET8
const float K = 3.0;
#else
const float K = 1.0;
#endif
#ifdef PK_CAMERA
float heightAt(vec2 uv) { return sheetDecode(pkSheetRead(uSheet, uv)).x; }
#elif defined(PK_EXPORT_WRAP)
// The tiled export: the slope at an edge texel reads the opposite edge (the sheet itself clamps), so the tile has no seam.
float heightAt(vec2 uv) { return sheetDecode(texture(uSheet, fract(uv))).x; }
#else
float heightAt(vec2 uv) { return sheetDecode(texture(uSheet, uv)).x; }
#endif
void main() {
  vec2 px = K / uSheetSize;
  float side = min(uSheetSize.x, uSheetSize.y);
  // The sheet point this pixel shades, as a sheet uv: the point under the pixel.
  vec2 sheetUv = vUv;
#ifdef PK_CAMERA
  // Under a perspective camera, where the pixel's ray meets the sheet's plane (beyond the sheet's edges too: the sheet's
  // reads there clamp to its edge). A ray that misses keeps the point under the pixel, a finite read that coverage 0
  // hides. The test fault 'camera-no-plane' keeps the point under the pixel for every ray.
  PkHit hit = pkCameraHit();
#ifndef PK_FAULT_CAMERA_NO_PLANE
  if (hit.sky < 0.5) sheetUv = hit.q * side / uSheetSize + 0.5;
#endif
#endif
#ifdef PK_CAMERA
  // Baked detail (Phase 4 Task 28 part D1): every continuous sheet read is filtered over this pixel's footprint
  // (glsl/sample.ts pkSheetRead, the mips derive.ts built). The slot is an id, read at level 0. The normal's central
  // differences step by the footprint's extent along each sheet axis (the gradients' larger component), at least K
  // texels, and read the same filtered height, so the slope is the filtered surface's.
  pkSheetFoot(pkFootNow, side / uSheetSize);
  vec4 e = pkSheetRead(uSheet, sheetUv), e0 = pkSheetLevel0(uSheet, sheetUv);
  vec4 c = sheetDecode(e);
  c.w = sheetDecode(e0).w;
  vec2 st = max(px, max(abs(pkSheetGx), abs(pkSheetGy)));
  vec4 ex1 = pkSheetRead(uSheet, sheetUv + vec2(st.x, 0.0)), ex0 = pkSheetRead(uSheet, sheetUv - vec2(st.x, 0.0));
  vec4 ey1 = pkSheetRead(uSheet, sheetUv + vec2(0.0, st.y)), ey0 = pkSheetRead(uSheet, sheetUv - vec2(0.0, st.y));
  float dx = (sheetDecode(ex1).x - sheetDecode(ex0).x) * side / (2.0 * st.x * uSheetSize.x);
  float dy = (sheetDecode(ey1).x - sheetDecode(ey0).x) * side / (2.0 * st.y * uSheetSize.y);
  // The seam normal (part F3, the driver's ruling): where the normal's footprints straddle slots (a filtered read's
  // stored slot differs from the level-0 texel's, glsl/sample.ts PK_SLOT_MIXED), the filtered heights spread the height
  // step between two materials over the footprint, and a highlight does not average that linearly. There the normal's
  // differences read level-0 heights over +-K texels, as the ortho path does.
  vec4 sd = abs(vec4(ex1.w, ex0.w, ey1.w, ey0.w) - e0.w);
  if (max(max(abs(e.w - e0.w), max(sd.x, sd.y)), max(sd.z, sd.w)) > PK_SLOT_MIXED) {
    dx = (sheetDecode(pkSheetLevel0(uSheet, sheetUv + vec2(px.x, 0.0))).x - sheetDecode(pkSheetLevel0(uSheet, sheetUv - vec2(px.x, 0.0))).x) * side * 0.5 / K;
    dy = (sheetDecode(pkSheetLevel0(uSheet, sheetUv + vec2(0.0, px.y))).x - sheetDecode(pkSheetLevel0(uSheet, sheetUv - vec2(0.0, px.y))).x) * side * 0.5 / K;
  }
#else
  vec4 c = sheetDecode(texture(uSheet, sheetUv));
  float dx = (heightAt(sheetUv + vec2(px.x, 0.0)) - heightAt(sheetUv - vec2(px.x, 0.0))) * side * 0.5 / K;
  float dy = (heightAt(sheetUv + vec2(0.0, px.y)) - heightAt(sheetUv - vec2(0.0, px.y))) * side * 0.5 / K;
#endif
  Surf s;
  s.uv = sheetUv;
  s.q = (sheetUv - 0.5) * uSheetSize / side;
  s.px = vUv * uView;
  s.n = normalize(vec3(-dx, -dy, 1.0)); // not-colour: surface normal from height slopes
  s.view = vec3(0.0, 0.0, 1.0); // not-colour: view axis
#ifdef PK_CAMERA
  // The view is the ray's reverse. The test fault 'camera-view-fixed' keeps it at +z.
#ifndef PK_FAULT_CAMERA_VIEW_FIXED
  s.view = -hit.dir;
#endif
  s.dist = hit.dist;
  s.foot = hit.foot;
  s.sky = hit.sky;
#endif
  s.height = c.x;
  s.coverage = clamp(c.y, 0.0, 1.0);
#ifdef PK_CAMERA
  // A ray that misses the plane meets no surface (with lights.sky on, the sky is drawn there after the lights). Beyond
  // the sheet's edges the plane has none either, unless a field's shade chunk defines PK_FIELD_UNBOUNDED: that field
  // runs to the horizon.
#ifdef PK_FIELD_UNBOUNDED
  if (s.sky > 0.5) s.coverage = 0.0;
#else
  if (s.sky > 0.5 || any(lessThan(sheetUv, vec2(0.0))) || any(greaterThan(sheetUv, vec2(1.0)))) s.coverage = 0.0;
#endif
#endif
  s.ink = c.z * uInkOn;
  s.slot = c.w;
#ifdef PK_CAMERA
  // The direction image (it exists where uHasParam is 1), filtered: the direction averages as a vector, so where one
  // heading holds over the footprint the mean keeps it, and where headings differ its length shrinks (dirLen); param
  // averages linearly. The warp share in its alpha is denim's derived image's input (DENIM_DERIVE), read there.
  vec4 de = uHasParam > 0.5 ? pkSheetRead(uDirTex, sheetUv) : vec4(0.0);
  vec2 dd = uHasDir > 0.5 ? dirDecode(de) : vec2(1.0, 0.0);
#else
  vec2 dd = uHasDir > 0.5 ? dirDecode(texture(uDirTex, sheetUv)) : vec2(1.0, 0.0);
#endif
  s.dirLen = min(length(dd), 1.0);
  s.dir = normalize(dd + 1e-6);
  // The direction image holds param in blue; a page without that image has no param to read.
#ifdef PK_CAMERA
  s.param = uHasParam > 0.5 ? paramDecode(de) : 0.0;
#else
  s.param = uHasParam > 0.5 ? paramDecode(texture(uDirTex, sheetUv)) : 0.0;
#endif
#ifdef PK_REST
  // The rest image's texel under this pixel (nearest): the offset in sheet px to where the point sat.
  s.restUv = sheetUv + restDecode(texture(uRestTex, sheetUv)) / uSheetSize;
  s.rest = (s.restUv - 0.5) * uSheetSize / side;
#else
  s.restUv = sheetUv;
  s.rest = s.q;
#endif
  MatOut m;
  int slot = int(c.w + 0.5);
  /*MATERIALS*/
#ifdef PK_TILT
  // The card turns: its normal (with the material's micro relief) turns by the tilt before any light reads it; the
  // grooves turn where the highlight lays them into 3D (specLobe, gratingSpec). Materials draw in the card's frame.
  m.n = uTilt * m.n;
#endif
  s.n = m.n;
#if defined(PK_SURROUND) && defined(PK_FAULT_FRESNEL_ALBEDO)
  // The test fault 'fresnel-albedo' (lights/sky.ts): the sky painted into the surface's colour by angle, after the tilt.
  m.albedo = pkFresnelAlbedo(s, m);
#endif
${blur ? REFLECT_PAINTED : ""}  LightSum L;
  L.diffuse = vec3(0.0); // not-colour: empty light sum
  L.spec = vec3(0.0); // not-colour: empty light sum
#ifdef PK_BACK
  // Light reaching the sheet's back from the lights behind it, spread by the material's frost.
  vec3 back = vec3(0.0); // not-colour: empty light sum
  // Bare ground (coverage 0) counts as opaque too: it shows the page's ground, unlit, whatever material the slot names,
  // so it skips the frost loop and takes the finish's normal path, as on a page with no glass.
#ifdef PK_FAULT_BACKLIGHT_GROUND_SPILL
  // The test fault 'backlight-ground-spill': the bare ground is not opaque, so the light behind reaches it (below).
  bool opaque = !any(greaterThan(m.transmit, vec3(0.0))); // not-colour: opaque test
#else
  bool opaque = s.coverage <= 0.0 || !any(greaterThan(m.transmit, vec3(0.0))); // not-colour: opaque test
#endif
#endif
  /*LIGHTS*/
#ifdef PK_CAMERA
  // A ray that misses the plane meets no ground either: nothing the lights leave for the bare ground (a ground shadow's
  // share, an ember's light) reaches it.
#ifdef PK_SHADOW
  if (s.sky > 0.5) pkShadowLost = vec3(0.0); // not-colour: empty light sum
#endif
#ifdef PK_EMIT
  if (s.sky > 0.5) pkEmit = vec3(0.0); // not-colour: empty light sum
#endif
#ifdef PK_SKY_SEEN
  // The visible sky (a surround that emits: lights.sky): where the ray misses the plane the eye sees the sky. It is
  // opaque and no light lights it, so the pixel is covered, holds no lit colour, and gives off the sky's radiance along
  // the ray alone (the surround's pkSkySeen), added after the coverage mix as an ember's light is. The display shows it
  // in place of the ground; the linear output writes it with alpha 1.
  if (s.sky > 0.5) {
    s.coverage = 1.0;
#ifdef PK_FAULT_SKY_ALBEDO
    // The test fault 'sky-albedo' (lights/sky.ts): the sky's radiance painted as the surface's colour and lit by the
    // ambient light alone, emitting nothing.
    m.albedo = pkSkySeen(s);
    L.diffuse = pkSkyAmbient;
    L.spec = vec3(0.0); // not-colour: empty light sum
#else
    L.diffuse = vec3(0.0); // not-colour: empty light sum
    L.spec = vec3(0.0); // not-colour: empty light sum
    pkEmit = pkSkySeen(s);
#endif
  }
#endif
#ifdef PK_DOME
  // A light that emits into the dome (Light.dome: lights.sun's disc and the glow round it) adds its radiance along a ray
  // that misses the plane, after the visible sky's (pkDome sums each such light's dome_$).
  if (s.sky > 0.5) pkEmit += pkDome(s);
#endif
#endif
  vec3 col = m.albedo * L.diffuse + L.spec;
#if defined(PK_SURROUND) && defined(PK_FAULT_FILL_PAINTED)
  // The test fault 'fill-painted' (lights/sky.ts): a sky-coloured multiply on the pixels whose light is under its cut.
  col = pkFillPainted(col, L.diffuse);
#endif
#ifdef PK_BACK
  col += m.transmit * back;
#endif
`;

// The display output's ground (the page's ground painted under the surface) and its last lines (the finish).
const DISPLAY_GROUND = /* glsl */ `
  // Where there is no surface (coverage 0) the page's ground shows, unlit. The planted fault 'shadow-ground-leak'
  // draws the ground shadow with 'shadow.ground' off.
#if defined(PK_SHADOW_GROUND) || (defined(PK_SHADOW) && defined(PK_FAULT_SHADOW_GROUND_LEAK))
  // The casting light's shadow on the bare ground ('shadow.ground'): the ground is multiplied by the share of the
  // light a surface there keeps (the lights' diffuse sum with the shadow, over it without), so it only darkens.
  vec3 w709 = vec3(0.2126, 0.7152, 0.0722); // not-colour: Rec. 709 luminance weights
  float kept = dot(L.diffuse, w709);
  float whole = kept + dot(pkShadowLost, w709);
  col = mix(uGround * (whole > 0.0 ? kept / whole : 1.0), col, s.coverage);
#else
  col = mix(uGround, col, s.coverage);
#endif
`;

// The display output's light added after the coverage mix (and the ground-spill fault), before the screen.
const DISPLAY_ADDED = /* glsl */ `
#if defined(PK_BACK) && defined(PK_FAULT_BACKLIGHT_GROUND_SPILL)
  col += (1.0 - s.coverage) * m.transmit * back;
#endif
#ifdef PK_EMIT
  col += pkEmit;
#endif
`;

// Shared by both outputs: the halftone screen, on 'col'. The display screens the colour on its ground; the linear
// output screens the surface's own colour, before the coverage multiply (LINEAR_PREMULTIPLY).
const SCREEN = /* glsl */ `
#ifdef PK_SCREEN
  // The halftone screen after light (finish.halftone): after light and shadow, before grain. Each cell prints one dot
  // of the lit colour, sized by screenArea so the cell brightens as the light grows. Under the test fault
  // 'halftone-lit-fixed' the area reads the colour before light (the unlit albedo on its ground), so the dots keep
  // their size whatever the light does.
#ifdef PK_FAULT_HALFTONE_LIT_FIXED
  vec3 scr = screen(col, screenArea(screenLuma(mix(uGround, m.albedo, s.coverage))), pkFrag());
#else
  vec3 scr = screen(col, screenArea(screenLuma(col)), pkFrag());
#endif
  // Only the listed slots are screened (finish.halftone.slots; unset, every slot), and printed ink is not: type and
  // line art print solid, so a pixel keeps its lit colour by its ink share. A whole share takes the screen exactly.
  float onScreen = uScreenSlots[clamp(slot, 0, 3)] * (1.0 - clamp(s.ink, 0.0, 1.0));
#ifdef PK_CAMERA
#ifdef PK_SKY_SEEN
  // The visible sky is no material's, so no screen prints on it: where the ray misses the plane the sky's light stays.
  if (s.sky > 0.5) onScreen = 0.0;
#endif
#endif
  col = onScreen >= 1.0 ? scr : onScreen > 0.0 ? mix(col, scr, onScreen) : col;
#endif
`;

// The display output's haze (PaintOptions.air, glsl/air.ts): the last step before the finish. The air lies between the
// eye and everything the ray meets on the plane, so it hazes the composited colour: the lit surface, the bare ground
// (coverage 0, the page's ground), the light added after the coverage mix (pkEmit, an ember's) and the halftone screen
// (the air is between the eye and the print). It dims by the share kept over the ray's distance and adds the sky's
// light toward the horizon for the rest. Only where the ray meets the plane: a ray that misses it sees the sky (the
// dome, the sun's disc and glow) unhazed. Compiles only under a perspective camera with air.
const DISPLAY_HAZE = /* glsl */ `
#ifdef PK_CAMERA
#ifdef PK_AIR
  if (s.sky < 0.5) col = pkHaze(col, pkHazeKeep(s.dist), hit.dir);
#endif
#endif
`;

const DISPLAY_OUT = /* glsl */ `
#ifdef PK_BACK
  // Glass lit from behind runs deep into the shoulder: its grain keeps its size there (finish.ts).
  o = vec4(finish(col, pkFrag(), opaque ? 0.0 : 1.0), 1.0);
#else
  o = vec4(finish(col, pkFrag()), 1.0);
#endif
}
`;

// The export variant's last lines (PK_EXPORT, Phase 5 Task 2): in place of the finish, main() writes one MatOut member per
// draw, chosen by `uExportChannel` (0 albedo, 1 normal, 2 rough). The normal is `pkExportN`, the material's `m.n` copied
// before the tilt turned it (EXPORT_CAPTURE), so a tilted card exports the same picture. The test faults:
// 'export-baked-light' writes the lit display colour as the albedo, 'export-flat-normal' writes (0, 0, 1) as the normal,
// 'export-rough-inverted' writes 1 - rough.
const EXPORT_OUT = /* glsl */ `
#ifdef PK_BACK
  vec4 pkLit = vec4(finish(col, pkFrag(), opaque ? 0.0 : 1.0), 1.0);
#else
  vec4 pkLit = vec4(finish(col, pkFrag()), 1.0);
#endif
#ifdef PK_FAULT_EXPORT_FLAT_NORMAL
  vec3 pkEn = vec3(0.0, 0.0, 1.0); // not-colour: a normal
#else
  vec3 pkEn = pkExportN;
#endif
#ifdef PK_FAULT_EXPORT_ROUGH_INVERTED
  float pkEr = 1.0 - m.rough;
#else
  float pkEr = m.rough;
#endif
#ifdef PK_FAULT_EXPORT_BAKED_LIGHT
  vec3 pkEa = pkLit.rgb;
#else
  vec3 pkEa = m.albedo;
#endif
  vec3 pkOut = uExportChannel == 0 ? pkEa : uExportChannel == 1 ? pkEn : vec3(pkEr); // not-colour: one MatOut member per draw
  o = vec4(pkOut, 1.0);
}
`;

// The albedo view's last lines (PK_ALBEDO_VIEW, the detail check's close view of a colour-led page): the display output, but
// the pixel is the material's unlit colour (`m.albedo`, ink printed) sRGB-encoded, with no light, shoulder, grain or dither.
const ALBEDO_OUT = /* glsl */ `
  o = vec4(srgbEncode(clamp(m.albedo, 0.0, 1.0)), 1.0);
}
`;

// The export variant's capture, right after the material dispatch and before the tilt block.
const EXPORT_CAPTURE = "\n  vec3 pkExportN = m.n; // not-colour: the material's normal, before the tilt\n";
// The reduced model's reset (PK_REDUCED): what three.js's standard material cannot show, taken out of the material.
const REDUCED_RESET = `\n  m.spec = ${INK_F0.toFixed(6)}; // three.js's dielectric F0 for every surface, as materials.picture takes\n  m.wrap = 0.0;\n  m.aniso = 0.0;\n  m.transmit = vec3(0.0); // not-colour: opaque\n  m.mirror = 0.0;\n`;

// Linear output (PK_LINEAR, Phase 4): premultiplied coverage. The page's ground is not painted: bare ground (coverage 0)
// is transparent, a surface's colour (screened, if the page has a screen) is multiplied by its coverage and its alpha is
// the coverage. Light added after the coverage mix (pkEmit) adds to rgb and not to alpha. A ground shadow
// ('shadow.ground') writes black with alpha the share of light it takes, laid under the surface's own alpha: laid over
// a scene it multiplies what is behind by the share kept.
const LINEAR_GROUND = /* glsl */ `
  float pkAlpha = s.coverage;
#if defined(PK_SHADOW_GROUND) || (defined(PK_SHADOW) && defined(PK_FAULT_SHADOW_GROUND_LEAK))
  vec3 w709 = vec3(0.2126, 0.7152, 0.0722); // not-colour: Rec. 709 luminance weights
  float kept = dot(L.diffuse, w709);
  float whole = kept + dot(pkShadowLost, w709);
  pkAlpha += (1.0 - s.coverage) * (1.0 - (whole > 0.0 ? kept / whole : 1.0));
#endif
#ifdef PK_EMIT
  // Emitted light joins the surface's colour before the screen, as on the display, so a fully covered pixel screens
  // the same colour in both outputs.
  col += pkEmit;
#endif
`;

// Linear output after the screen: premultiplied by coverage. The screened colour (the dot of the lit colour on the
// screen's paper) is multiplied by coverage, so rgb never exceeds a times it at a coverage edge; the emitted light
// over the uncovered share is added back unscreened (rgb only, a unchanged), so bare ground under an ember keeps its
// light and no screen's paper. With no screen this is col * coverage + pkEmit. The ground-spill fault adds after.
const LINEAR_PREMULTIPLY = /* glsl */ `
  col *= s.coverage;
#ifdef PK_EMIT
  col += (1.0 - s.coverage) * pkEmit;
#endif
#if defined(PK_BACK) && defined(PK_FAULT_BACKLIGHT_GROUND_SPILL)
  col += (1.0 - s.coverage) * m.transmit * back;
#endif
`;

// The linear output's haze (PaintOptions.air, glsl/air.ts), after the premultiply and before the last line: the air laid
// as an "over" layer of alpha 1 - keep and premultiplied colour (1 - keep) x H, where keep is the share the ray keeps
// and H the sky's light toward the horizon (0 with no surround):
//   rgb' = keep x rgb + (1 - keep) x H,   a' = keep x a + (1 - keep).
// Laid over the host's scene B (premultiplied "over": out = rgb' + (1 - a') x B), and since 1 - a' = keep x (1 - a):
//   out = keep x (rgb + (1 - a) x B) + (1 - keep) x H,
// the display's haze of the whole composite, so the scene behind bare ground (a 0) is hazed as the ground is on the
// display. With no surround H is 0 and the haze only dims. Only where the ray meets the plane, as on the display.
const LINEAR_HAZE = /* glsl */ `
#ifdef PK_CAMERA
#ifdef PK_AIR
  if (s.sky < 0.5) {
    float keep = pkHazeKeep(s.dist);
    col = pkHaze(col, keep, hit.dir);
    pkAlpha = keep * pkAlpha + (1.0 - keep);
  }
#endif
#endif
`;

// Linear output's last line: no shoulder, grain, encode or dither (finish.ts GLSL_LINEAR_OUT).
const LINEAR_OUT = /* glsl */ `
  o = pkLinearOut(col, pkAlpha);
}
`;

// The light in the air (Light.inAir: a lamp's halo), its own sum so that main()'s clearing of pkEmit on a ray that misses
// the plane does not take it. Stitched in only when a light is inAir (PK_AIR_LIGHT), so a paint with none holds none of it.
const GLSL_AIR_LIGHT = /* glsl */ `// The light the air gives toward the eye along the pixel's ray (Light.inAir: a lamp's halo).
vec3 pkAirLight = vec3(0.0); // not-colour: empty light sum
`;

// The light in the air on a ray that meets the plane: where the emitted light joins (after the coverage mix, before the
// screen), so the haze then dims it with the surface. Both outputs; in the linear output the uncovered share is added
// back after the premultiply (LINEAR_AIR_UNCOVERED), as pkEmit's is.
const AIR_ON_PLANE = /* glsl */ `
#ifdef PK_CAMERA
  if (s.sky < 0.5) col += pkAirLight;
#else
  col += pkAirLight;
#endif
`;

// The linear output's light in the air over the uncovered share, after the premultiply (rgb only, as pkEmit's).
const LINEAR_AIR_UNCOVERED = /* glsl */ `
#ifdef PK_CAMERA
  if (s.sky < 0.5) col += (1.0 - s.coverage) * pkAirLight;
#else
  col += (1.0 - s.coverage) * pkAirLight;
#endif
`;

// The light in the air on a ray that misses the plane (only under a perspective camera): after the visible sky and the
// haze, unhazed, as the sky is; rgb only in the linear output.
const AIR_ON_SKY = /* glsl */ `
#ifdef PK_CAMERA
  if (s.sky > 0.5) col += pkAirLight;
#endif
`;

// The shade pass's main(): the display output's (today's, unchanged) or the linear output's. Each part's template opens
// on a new line for reading; the parts after the first drop that one newline, so the display parts join to exactly the
// one main() they were written as. `airLight` (a light is Light.inAir) adds the light in the air's parts; off, main() is
// as it was before them.
const mainOf = (output: ShadeOutput, airLight = false, blur = false, exporting = false, albedoView = false) => {
  const MAIN_HEAD = mainHead(blur);
  const air = (p: string) => (airLight ? [p] : []);
  return (
    output === "linear"
      ? [MAIN_HEAD, LINEAR_GROUND, ...air(AIR_ON_PLANE), SCREEN, LINEAR_PREMULTIPLY, ...air(LINEAR_AIR_UNCOVERED), LINEAR_HAZE, ...air(AIR_ON_SKY), LINEAR_OUT]
      : [MAIN_HEAD, DISPLAY_GROUND, DISPLAY_ADDED, ...air(AIR_ON_PLANE), SCREEN, DISPLAY_HAZE, ...air(AIR_ON_SKY), albedoView ? ALBEDO_OUT : exporting ? EXPORT_OUT : DISPLAY_OUT]
  )
    .map((p, i) => (i === 0 ? p : p.slice(1)))
    .join("");
};

// The probe mains (Phase 4 Task 0): one texel of the draw is one input, and the pass writes what one engine function gives
// for it, as float32. They replace main() (`shadeSource`'s `probe`), so a probe reads the engine's own GLSL and never a
// copy of it. "sky": row 0 of the input holds directions and row 1 normals; row 0 of the output is `pkSurround` of the
// direction and row 1 `pkSurroundFill` of the normal. "water": the input is sheet points; the output is (height, slope x,
// slope y, the footprint's `pkSeaFoot` in metres) in row 0 and (the slope variance `spread` x and y, the rest point `pkSeaP`
// in metres) in row 1, from `pkWaterAt` at the time `uProbeT` and the footprint matrix `uProbeF`, in sheet units. A page
// whose water defines no `pkSeaP` (not an ocean) reads 0 for them. No camera hit and no derivative is read, so a probe
// needs no ray.
const PROBE_SKY = /* glsl */ `
#define PK_PROBE_SKY
uniform sampler2D uProbeIn;
in vec2 vUv;
out vec4 o;
void main() {
  ivec2 P = ivec2(pkFrag());
  vec3 v = texelFetch(uProbeIn, P, 0).xyz; // not-colour: a direction (row 0) or a normal (row 1)
  o = vec4(P.y == 0 ? pkSurround(v) : pkSurroundFill(v), 1.0);
}
`;
const PROBE_WATER = /* glsl */ `
#define PK_PROBE_WATER
uniform sampler2D uProbeIn;
uniform float uProbeT;
uniform mat2 uProbeF;
in vec2 vUv;
out vec4 o;
void main() {
  ivec2 P = ivec2(pkFrag());
  vec2 q = texelFetch(uProbeIn, ivec2(P.x, 0), 0).xy;
  WaterSample w = pkWaterAt(q, uProbeT, uProbeF);
#ifdef PK_OCEAN
  o = P.y == 0 ? vec4(w.h, w.slope, pkSeaFoot) : vec4(w.spread, pkSeaP);
#else
  o = P.y == 0 ? vec4(w.h, w.slope, 0.0) : vec4(w.spread, 0.0, 0.0);
#endif
}
`;

/** What a probe pass evaluates (`shadeSource`'s `probe`). */
export type ProbeKind = "sky" | "water";

/**
 * A define-gated variant of the shade pass (`shadeSource`'s `variant`). "export" (PK_EXPORT, Phase 5 Task 2) writes one
 * MatOut member per draw (`uExportChannel`) in place of the lit colour; "reduced" (PK_REDUCED) zeroes the MatOut members
 * three.js's standard material cannot show (wrap, aniso, transmit, mirror) and lights as usual; "albedo" (PK_ALBEDO_VIEW) draws
 * the display output with each pixel the material's unlit colour (sRGB-encoded `m.albedo`, ink printed), the detail check's
 * close view of a colour-led page. Unset, the source is as it was.
 */
export type ShadeVariant = "export" | "export-tiled" | "reduced" | "reduced-tiled" | "albedo";
/** The reduced variants. "reduced-tiled" (a page with `exportRepeat`) also draws each material's `glslTiled` and defines `uExportShift` (0), so the round-trip compare reads the same fibre and pulp terms the exported pictures carry. */
const EXPORT_SHIFT_DECL = "uniform vec2 uExportShift; // not-colour: the export check's domain shift, in tiles (matte's tiling colour variation)\n";
/** The shade variant a page draws with, from the reduced-model switch, the page's `exportRepeat` and the albedo view: a repeating page's reduced model reads the tiled terms. */
export function displayVariant(o: { reducedModel: boolean; exportRepeat?: boolean; albedoView?: boolean }): ShadeVariant | undefined {
  if (o.reducedModel) return o.exportRepeat ? "reduced-tiled" : "reduced";
  return o.albedoView ? "albedo" : undefined;
}
const isReduced = (v?: ShadeVariant) => v === "reduced" || v === "reduced-tiled";
/** The export variants. "export-tiled" also wraps the height reads that make the normal (`fract`), so the picture's slopes at one edge read the opposite edge and the tile repeats without a seam. */
const isExport = (v?: ShadeVariant) => v === "export" || v === "export-tiled";

const SAFE_ID = /^[a-z][a-z0-9]*$/i;
const prefix = (id: string, i: number) => {
  if (!SAFE_ID.test(id)) throw new Error(`paint-kit: material or light id "${id}" must be letters and digits`);
  return `${id}_${i}`;
};

/** The fields' shade chunks (`Field.shade`), each distinct source once, in field order. */
export const fieldChunks = (fields: Field[]): string[] => [...new Set(fields.flatMap((f) => (f.shade ? [f.shade.glsl] : [])))];

/** The types a prototype may name ahead of the parts: GLSL's own and Surf's, MatOut's and LightSum's declarations. */
const EARLY_TYPES = /^(?:void|float|int|uint|bool|[iu]?vec[234]|mat[234]|sampler2D|Surf|MatOut|LightSum)$/;
/** Where the shade source's parts begin: after the header, the defines and the structs. */
const PARTS_FROM_HERE = "// The parts.\n";
/**
 * What the shade pass compiles: `shadeSource`, with a declaration of every function in its parts put before the first of
 * them, so a part may call a function from any other whatever order they are joined in. GLSL needs a function declared
 * before its call, and each order was once a page that did not compile (foil under a sky). A declaration of a function
 * an `#ifdef` leaves out is legal: nothing calls it. A function that takes a type its own part declares (the water's) has none.
 */
export function programSource(materials: Material[], lights: Light[], opts: ShadeSourceOptions = {}): string {
  const [head, parts] = shadeSource(materials, lights, opts).split(PARTS_FROM_HERE) as [string, string];
  const ahead = new Set<string>();
  for (const [, ret, name, params] of parts.matchAll(/^(\w+) (\w+)\(([^)]*)\) *\{/gm)) {
    if (name === "main") continue;
    const types = params!.split(",").map((p) => p.trim().replace(/^(?:const |in |out |inout )+/, "").split(/\s+/)[0]!);
    if ([ret!, ...types].every((t) => t === "" || EARLY_TYPES.test(t))) ahead.add(`${ret} ${name}(${params});`);
  }
  return `${head}${[...ahead].join("\n")}\n${parts}`;
}

/** What `shadeSource` stitches in beside the materials and lights (each explained at the function). Every one has a default. */
export type ShadeSourceOptions = {
  /** Default true: the sheet is a float texture. */
  float?: boolean;
  finish?: boolean;
  chunks?: string[];
  defines?: string;
  rest?: boolean;
  restIgnoredBy?: string;
  screen?: boolean;
  tilt?: boolean;
  output?: ShadeOutput;
  quality?: boolean;
  camera?: Camera["kind"];
  air?: boolean;
  probe?: ProbeKind | undefined;
  variant?: ShadeVariant | undefined;
  metric?: boolean;
};

/**
 * The stitched fragment source for these materials and lights. `finish: false` is the "nofinish" test fault.
 * `chunks` are the fields' shade chunks (`fieldChunks`), stitched in before the materials; `defines` are test-fault
 * defines (`#define ...` lines) put after the header. `rest`: the sheet has a rest image the pass reads. `screen`: the
 * finish's halftone screen after light is on (`finish.halftone`); off, the source holds none of it. `tilt`: the page
 * tilts (`PaintOptions.tilt`), so the surface's normal and grooves turn by the uniform `uTilt`; off, the source holds
 * none of it. A surround (`Light.surround`, at most one) defines `pkSurround`: its GLSL is stitched in under `PK_SURROUND`
 * before the fields' chunks and the materials, so any part may call it; the other lights follow the materials.
 * `output`: "display" (default) is today's source, unchanged; "linear" defines `PK_LINEAR` and swaps main()'s ground
 * mix and last line for the linear output's (premultiplied coverage, `pkLinearOut`: no shoulder, grain, encode or dither).
 * `quality`: a host painter's source (Phase 4 Task 20): it defines PK_QUALITY, which compiles the PK_QUALITY blocks
 * (GLSL_QUALITY's `uQuality` and the spends); off (the standalone path), those blocks are inert.
 * `camera`: the camera's kind (Phase 4 Task 22). "perspective" defines PK_CAMERA and stitches in glsl/camera.ts, which
 * compiles the PK_CAMERA blocks (the ray, the hit point, `s.view` from the ray, Surf's `dist`, `foot` and `sky`), and
 * glsl/footprint.ts after GLSL_QUALITY (`pkDrawn`: detail sized to the screen, Phase 4 Task 28); "ortho" (default) holds
 * none of either. A field's shade chunk that defines PK_FIELD_UNBOUNDED keeps its coverage beyond the sheet's edges under
 * PK_CAMERA, page-wide: every slot on that page then reads to the horizon (the sheet's reads clamp to its edge). With a surround that emits (`lights.sky`), "perspective" also defines PK_SKY_SEEN (and PK_EMIT):
 * a ray that misses the plane draws the sky's radiance there (`pkSkySeen`), opaque; "ortho" defines neither for it.
 * `probe`: a probe program (Phase 4 Task 0): main() is the probe main for that kind (PROBE_SKY, PROBE_WATER, which define
 * PK_PROBE_SKY or PK_PROBE_WATER) in place of the shade pass's; everything before main() is the shade pass's, so a probe
 * reads the engine's own functions. Unset (every paint's draw), the source is unchanged.
 * `air`: the paint has air (`PaintOptions.air`, Phase 4 Task 26). It defines PK_AIR and stitches in glsl/air.ts after the
 * surround (`uAir`, `pkAirKeep`; under PK_CAMERA too, the haze, which main() applies last before the finish where the
 * ray meets the plane: DISPLAY_HAZE, LINEAR_HAZE). Off (default), the source holds none of it; under the ortho camera it
 * compiles no haze. A light that puts light into the air (`Light.inAir`: a lamp's halo) defines PK_AIR_LIGHT and stitches
 * in `pkAirLight` (GLSL_AIR_LIGHT) and main()'s parts that add it (AIR_ON_PLANE before the haze where the ray meets the
 * plane, AIR_ON_SKY after it where the ray misses); with none, the source holds none of it.
 * `variant`: "export" or "reduced" (`ShadeVariant`); each defines its PK_ key and adds its lines to main(), and unset the
 * source is exactly what it was.
 */
export function shadeSource(materials: Material[], lights: Light[], opts: ShadeSourceOptions = {}): string {
  const { float = true, finish = true, chunks = [], defines = "", rest = false, restIgnoredBy = "", screen = false, tilt = false, output = "display", quality = false, camera = "ortho", air = false, probe, variant, metric = false } = opts;
  if (materials.length < 1 || materials.length > 4) throw new Error(`paint-kit: paint takes 1 to 4 materials, got ${materials.length}`);
  assertOneShadow(lights);
  assertOneSurround(lights);
  const grating = materials.some((m) => m.grating);
  const film = materials.some((m) => m.film);
  // The roughness blur (lights/surround.ts): only with a surround and a material that blurs its reflection, one that sets
  // MatOut's "blur" (whatever the material calls its MatOut) or prints ink (printInk blurs ink's small mirror). Every
  // other page's text holds none of it (PK_SURROUND_BLUR).
  const blurs = lights.some((l) => l.surround) && materials.some((m) => /\.blur\b|\bprintInk\(/.test(m.glsl));
  // Water that absorbs with depth (materials.water with absorb): pkAbsorb, under PK_ABSORB.
  const absorb = materials.some((m) => m.absorb);
  // Water with a sun glint (materials.water with glint): the sea's own highlight lobe, under PK_SEA_GLINT.
  const glint = materials.some((m) => m.glint);
  // `restIgnoredBy`: the test faults 'rest-ignored-<id>'. That one material samples its texture at the screen
  // position (s.q) where it reads the rest position (s.rest); every other reader still reads the rest position.
  // `metric`: the paint's sheet has a real size (`PaintOptions.metres`): a material with a metric text draws it (`Material.glslMetric`,
  // `glslMetricTiled`), which reads `uSheetMm`. Off (every art page), the source is as it was.
  const glslOf = (m: Material) => {
    const tiled = variant === "export-tiled" || variant === "reduced-tiled";
    const own = metric && m.glslMetric !== undefined ? (tiled ? (m.glslMetricTiled ?? m.glslMetric) : m.glslMetric) : tiled && m.glslTiled !== undefined ? m.glslTiled : m.glsl;
    return m.id === restIgnoredBy ? own.replace(/\bs\.rest\b/g, "s.q") : own;
  };
  const mats = materials.map((m, i) => glslOf(m).replaceAll("$", prefix(m.id, i))).join("\n");
  const lightGlsl = (keep: (l: Light) => boolean) => lights.map((l, i) => (keep(l) ? l.glsl.replaceAll("$", prefix(l.id, i)) : "")).filter(Boolean).join("\n");
  const lits = lightGlsl((l) => !l.surround);
  const surround = lightGlsl((l) => l.surround === true);
  // A surround that emits is the visible sky, seen only where a ray misses the plane: only under a perspective camera
  // (PK_SKY_SEEN). Under the ortho camera no ray misses, so it adds no PK_EMIT either and its source holds none of it.
  const skySeen = camera === "perspective" && lights.some((l) => l.surround && l.emits);
  // A light that emits into the dome (Light.dome: lights.sun's disc and glow) shows only where a ray misses the plane, so
  // only under a perspective camera (PK_DOME); under the ortho camera it adds no PK_EMIT and its dome_$ does not compile.
  const dome = camera === "perspective" && lights.some((l) => l.dome);
  const emits = lights.some((l) => l.emits && (l.surround ? skySeen : l.dome ? dome : true));
  // A light that puts light into the air (Light.inAir: a lamp's halo) adds to pkAirLight, its own sum (PK_AIR_LIGHT).
  const airLight = lights.some((l) => l.inAir);
  // pkDome: the sum of every dome light's dome_$, which main() adds to pkEmit where the ray misses (PK_DOME).
  const domeSum = dome ? `vec3 pkDome(Surf s) { return ${lights.flatMap((l, i) => (l.dome ? [`dome_${prefix(l.id, i)}(s)`] : [])).join(" + ")}; }\n` : "";
  // The water material and light read the surface from the water field's shade chunk.
  // One page has one water: two chunks that each define pkWater (fields.water and fields.ocean) would redefine it.
  if (chunks.filter((c) => /\bWaterSample pkWater\(/.test(c)).length > 1)
    throw new Error("paint-kit: one page has one water: fields.water or fields.ocean");
  // The ocean has no floor: a light through water (waterAt) or a water floor (the material's under, waterSeen) with it.
  if (chunks.some((c) => /#define PK_OCEAN\b/.test(c)) && /\b(waterAt|waterSeen)\(/.test(mats + lits))
    throw new Error("paint-kit: the ocean has no floor: use fields.water");
  // The material reads the sample (pkWater), which the pool's chunk or the ocean's provides; the light reads waterAt.
  if (/\b(waterAt|pkWater)\(/.test(mats + lits) && !chunks.some((c) => /\b(Water waterAt|WaterSample pkWater)\(/.test(c)))
    throw new Error("paint-kit: materials.water and lights.throughWater read the water field: add fields.water to the paint");
  const dispatch = materials
    .map((m, i) => (i === 0 ? "" : `if (slot == ${i}) m = mat_${prefix(m.id, i)}(s); else `))
    .join("")
    .concat(`m = mat_${prefix(materials[0]!.id, 0)}(s);`)
    .concat(isReduced(variant) ? REDUCED_RESET : isExport(variant) ? EXPORT_CAPTURE : "")
    // The test fault 'gobo-on-albedo': a light's gobo multiplies the surface's colour (every light's, the fill's too,
    // and with the key off) where it should mask the key's own light (lights/basic.ts `KEY_GOBO_MASK`).
    .concat(lights.map((l, i) => (l.gobo ? `\n#ifdef PK_FAULT_GOBO_ON_ALBEDO\n  m.albedo *= gobo_${prefix(l.id, i)}(s);\n#endif\n` : "")).join(""));
  // A light behind the sheet adds to the back light only, read over the frost's taps, and only where the material
  // passes light (the frost loop is skipped on opaque pixels).
  // The light that casts: its own light, then its shadow (the march's visibility) on both its terms, before the
  // finish. Under the test fault 'shadow-spec-only' the shadow takes the highlight only.
  // A light with a bounce (`Light.bounce`) adds its `bounce_$` to the diffuse sum after its own light, outside the cast's
  // visibility and outside `pkShadowLost`: the bounce reaches a face from the ground, not along the light, so nothing
  // that masks the light on its way in (its shadow; its gobo, which lives in `light_$`) touches it. Under the test
  // fault 'bounce-shadowed' a casting light's visibility multiplies its bounce too.
  const bounced = (l: Light, p: string, cast: boolean) =>
    !l.bounce ? "" : cast ? `\n#ifdef PK_FAULT_BOUNCE_SHADOWED\n  L.diffuse += bounce_${p}(s, m) * v;\n#else\n  L.diffuse += bounce_${p}(s, m);\n#endif\n` : ` L.diffuse += bounce_${p}(s, m);`;
  const cast = (l: Light, p: string) =>
    `{ LightSum k = light_${p}(s, m); float v = shadowMarch(s, ray_${p}(s), u_${p}_soft);\n` +
    `#ifdef PK_FAULT_FILL_SHADOWED\n  pkCastVis = v;\n#endif\n` +
    `#ifdef PK_FAULT_SHADOW_SPEC_ONLY\n  L.diffuse += k.diffuse;\n#else\n  L.diffuse += k.diffuse * v; pkShadowLost += k.diffuse * (1.0 - v);\n#endif\n` +
    `  L.spec += k.spec * v;${bounced(l, p, true)} }`;
  // The test fault 'sky-albedo' (lights/sky.ts): each ambient light's light also goes to the sum that lights the painted
  // sky. Only where the sky is seen (PK_SKY_SEEN), so an ortho page's source holds none of it.
  const SKY_ALBEDO_AMBIENT = "\n#ifdef PK_FAULT_SKY_ALBEDO\n  pkSkyAmbient += k.diffuse;\n#endif\n";
  const sum = lights
    .map((l, i) =>
      l.behind
        ? `if (!opaque) { Surf t = s; for (int f = 0; f < FROST_TAPS; f++) { t.q = s.q + m.frost * frostTap(f); back += light_${prefix(l.id, i)}(t, m).diffuse / float(FROST_TAPS); } }`
        : l.shadow
          ? cast(l, prefix(l.id, i))
          : `{ LightSum k = light_${prefix(l.id, i)}(s, m); L.diffuse += k.diffuse; L.spec += k.spec;${bounced(l, prefix(l.id, i), false)}${skySeen && l.id === "ambient" ? SKY_ALBEDO_AMBIENT : ""} }`,
    )
    .join("\n  ");
  // A ray that misses the plane meets no surface: no light is worked out for it, and what the eye sees there (the visible
  // sky, the dome) comes after the lights. A light in the air is worked out there too (its halo lies on those rays), and so
  // is every variant. The materials run on every ray: inside a branch their derivatives are undefined, and water to the
  // horizon drew twice as slowly in one.
  const skips = camera === "perspective" && !airLight && variant === undefined;
  const lightsRun = skips && sum ? `${MEETS.slice(1)}  if (meets) {\n  ${sum}\n  }` : sum;
  const head =
    HEADER +
    defines +
    (quality ? "#define PK_QUALITY\n" : "") +
    (isExport(variant) ? "#define PK_EXPORT\n" + (variant === "export-tiled" ? "#define PK_EXPORT_WRAP\n" : "") + "uniform int uExportChannel; // not-colour: 0 albedo, 1 normal, 2 rough\n" + (variant === "export-tiled" ? EXPORT_SHIFT_DECL : "") : isReduced(variant) ? "#define PK_REDUCED\n" + (variant === "reduced-tiled" ? EXPORT_SHIFT_DECL : "") : variant === "albedo" ? "#define PK_ALBEDO_VIEW\n" : "") +
    (rest ? "#define PK_REST\n" : "") +
    (metric ? "uniform float uSheetMm; // the sheet's short side in mm (PaintOptions.metres)\n" : "") +
    (lights.some((l) => l.behind) ? "#define PK_BACK\n" : "") +
    (lights.some((l) => l.shadow) ? "#define PK_SHADOW\n" : "") +
    (lights.some((l) => l.shadow?.ground) ? "#define PK_SHADOW_GROUND\n" : "") +
    (emits ? "#define PK_EMIT\n" : "") +
    (surround ? "#define PK_SURROUND\n" : "") +
    (blurs ? "#define PK_SURROUND_BLUR\n" : "") +
    (blurs && materials.some((m) => m.soft) ? "#define PK_BLUR_VAR\nvec2 pkBlurVar = vec2(0.0); // not-colour: a slope variance per sheet axis, set by the material that shades the pixel\n" : "") +
    (lights.some((l) => l.bounce) ? "#define PK_BOUNCE\n" : "") +
    (lights.some((l) => l.gobo) ? "#define PK_GOBO\n" : "") +
    (screen ? "#define PK_SCREEN\n" : "") +
    (tilt ? "#define PK_TILT\n" : "") +
    (camera === "perspective" ? "#define PK_CAMERA\n" : "") +
    (skySeen ? "#define PK_SKY_SEEN\n" : "") +
    (dome ? "#define PK_DOME\n" : "") +
    (grating ? "#define PK_GRATING\n" : "") +
    (film ? "#define PK_FILM\n" : "") +
    (absorb ? "#define PK_ABSORB\n" : "") +
    (glint ? "#define PK_SEA_GLINT\n#define PK_SEA_VTOT\n" : "") +
    (air ? "#define PK_AIR\n" : "") +
    (airLight ? "#define PK_AIR_LIGHT\n" : "") +
    (finish ? "" : NOFINISH_DEFINE) +
    (output === "linear" ? "#define PK_LINEAR\n" : "") +
    // A standalone page's linear frame is only read, by the checks; a host's is its picture.
    (output === "linear" && !quality ? "#define PK_KEEP_NAN\n" : "") +
    sheetDefines(float) +
    GLSL_OKLAB +
    GLSL_HASH +
    GLSL_NOISE +
    GLSL_FBM +
    ((variant === "export-tiled" || variant === "reduced-tiled") ? GLSL_TILE_NOISE : "") +
    GLSL_SHEET_CODEC +
    (camera === "perspective" ? GLSL_SHEET_SAMPLE : "") +
    glslSurf(blurs, glint);
  const parts =
    (camera === "perspective" ? GLSL_CAMERA : "") +
    GLSL_FRESNEL +
    GLSL_QUALITY +
    (camera === "perspective" ? GLSL_FOOTPRINT : "") +
    GLSL_SHADOW +
    GLSL_BOUNCE +
    GLSL_FINISH +
    (output === "linear" ? GLSL_LINEAR_OUT : "") +
    (lights.some((l) => l.gobo) ? GLSL_GOBO : "") +
    (grating || film ? GLSL_SPECTRUM : "") +
    (grating ? GLSL_GRATING : "") +
    (film ? GLSL_FILM : "") +
    (absorb ? GLSL_ABSORB : "") +
    GLSL_SPEC_COLOUR +
    (surround ? surround + "\n" : "") +
    (air ? GLSL_AIR : "") +
    (airLight ? GLSL_AIR_LIGHT : "") +
    chunks.join("\n") +
    (glint ? (chunks.some((c) => /#define PK_OCEAN\b/.test(c)) ? glslSeaGlint(/PK_FAULT_SEA_GLINT_FIXED/.test(defines) ? lights.find((l) => !l.surround && l.testPositions)?.testPositions!(0)["dir"] as number[] | undefined : undefined) : GLSL_SEA_GLINT_NONE) : "") +
    "\n" +
    mats +
    "\n" +
    lits +
    (dome ? "\n" + domeSum : "") +
    (probe ? (probe === "sky" ? PROBE_SKY : PROBE_WATER) : mainOf(output, airLight, blurs, isExport(variant), variant === "albedo" && output === "display").replace("/*MATERIALS*/", dispatch).replace("/*LIGHTS*/", lightsRun));
  return head + PARTS_FROM_HERE + parts;
}

/** What the shade pass writes: "display" (the finish, to an 8-bit canvas) or "linear" (scene-linear light, premultiplied). */
export type ShadeOutput = "display" | "linear";

export type ShadeInput = {
  /** Default "display". "linear" draws the linear output's program (`shadeSource`'s `output`), kept beside the display one. */
  output?: ShadeOutput;
  /** A define-gated variant of the program (`ShadeVariant`), kept beside the display one. Unset, the shade pass as it was. */
  variant?: ShadeVariant;
  /** With the "export" variant: the MatOut member this draw writes, 0 albedo, 1 normal, 2 rough. */
  exportChannel?: number;
  /** With the "export-tiled" variant: the domain shift in tiles (`uExportShift`), the same the fields draw with, so a material's own tiling variation moves with them. */
  exportShift?: number;
  /** The sheet's short side in mm (`PaintOptions.metres` x 1000): the program reads each material's metric text and `uSheetMm`. Unset, the source is as it was. */
  sheetMm?: number;
  /** The framebuffer to draw to; default null, the canvas. */
  target?: WebGLFramebuffer | null;
  /**
   * Host mode (paint.ts): the corner of the host's rect in the target, in drawing-buffer px from its bottom-left. The
   * viewport and the scissor sit at the rect, and `uOrigin` (`pkFrag()`) is its corner, so pixel positions count from
   * it. Unset on the standalone path: viewport at (0, 0), no scissor, `uOrigin` (0, 0).
   */
  rect?: { x: number; y: number };
  /** The part of the target to draw, in its px from the bottom left; unset, the whole picture. For a read of a few pixels. */
  only?: { x: number; y: number; w: number; h: number };
  sheet: Sheet;
  /** Drawing-buffer size of the canvas, or of the host's rect. */
  width: number;
  height: number;
  ramp: Ramp;
  materials: Material[];
  /** Uniforms per material as resolved against the ramp now, by index: `uniforms` with `resolve(ramp)` laid over. */
  materialUniforms: Uniforms[];
  lights: Light[];
  /** Uniforms per light as drawn now, by index: resolved, with its per-draw hooks laid over (pointer.ts `uniforms`). */
  lightUniforms: Uniforms[];
  /** The paint's fields: their shade chunks are stitched in and their shade uniforms set. */
  fields: Field[];
  time: number;
  detail: number;
  seed: number;
  grain: number;
  /**
   * The halftone screen after light: cell in drawing-buffer px, angle in radians, ground as linear colour, and `slots`
   * as one weight per material slot (1 screened, 0 not); or none.
   */
  screen: { cell: number; angle: number; ground: Vec3; slots: [number, number, number, number] } | null;
  inkOn: boolean;
  /** The sky's direction in the sheet's frame, unit length (`PaintOptions.up`, resolved): the uniform `uUp`. */
  up: Vec3;
  /**
   * The tilt's rotation on a page that tilts (`PaintOptions.tilt`, pointer.ts `tiltTurn`: 9 numbers, column order),
   * turning the surface's normal and grooves; null when the page does not tilt, and the source holds no tilt code.
   */
  tilt: number[] | null;
  /** Test seam: the engine pointer in canvas fractions, set only under the `iridescence-pointer-x` fault (paint.ts). */
  faultPointer?: [number, number];
  /** Host mode's quality, 0..1, clamped by paint.ts (`HostDraw.quality`): `uQuality`. Read only by a shade made with `quality` on. */
  quality?: number;
  /**
   * A perspective camera in the sheet's frame (camera.ts `cameraMatrices`): the eye and the inverse view-projection, 16
   * numbers in column order, for this draw's rect (`uEye`, `uInvViewProj`). Unset or null: the ortho camera, and the
   * source holds no camera code.
   */
  camera?: { eye: Vec3; invViewProj: number[] } | null;
  /**
   * Test seam: the camera the page was painted with (`uFaultEye`, `uFaultInvViewProj`), in the same form as `camera`,
   * set only under the `haze-screen-gradient` fault (paint.ts); the fault's haze reads distance through it.
   */
  faultCamera?: { eye: Vec3; invViewProj: number[] };
  /**
   * The air (`PaintOptions.air`, checked by glsl/air.ts `checkAir`): `uAir` = (density, metres). Unset or null: no air,
   * and the source holds no air code.
   */
  air?: { density: number; metres: number } | null;
  /**
   * Under a perspective camera (derive.ts, Phase 4 Task 28 part D1): each material's derived image by index, bound to
   * `u_<id>_<n>_derived` on the unit after the pictures. Unset under the ortho camera, which binds nothing new.
   */
  derived?: (WebGLTexture | null)[];
};

export type Shade = {
  draw(input: ShadeInput): void;
  /** Builds the program `draw(input)` uses, and draws nothing. */
  build(input: ShadeInput): void;
  /**
   * One probe pass (`shadeSource`'s `probe`): `input` (RGBA32F, n x rows) is bound to `uProbeIn`, the program is the shade
   * pass's own text with its main() swapped, built from the same defines, and its n x rows RGBA32F output is read back.
   * `uniforms` sets the probe's own uniforms (a float, or a 2 x 2 matrix as four floats, column major).
   */
  probe(kind: ProbeKind, i: ShadeInput, input: Float32Array, n: number, rows: number, uniforms: { t?: number; foot?: number[] }): Float32Array;
  compiles(): number;
  dispose(): void;
};

/** The first texture unit for field and material pictures: 0 is the sheet, 1 the direction image, 2 the rest image. */
const FIRST_PICTURE_UNIT = 3;
/**
 * The texture units a shade draw binds (0 to the result - 1): the sheet, the direction image and the rest image on 0 to
 * 2, then one unit per picture of every field's shade chunk and every material, as `draw` hands them out. Host mode
 * saves and restores these (gl-state.ts).
 */
export const unitsOf = (materials: Material[], fields: Field[]): number =>
  FIRST_PICTURE_UNIT +
  [...fields.map((f) => f.shade?.textures), ...materials.map((m) => m.textures)].reduce((n, t) => n + (t ? Object.keys(t).length : 0), 0) +
  // A field's live images (`Field.shade.live`), one unit each after that field's pictures; their keys are fixed.
  fields.reduce((n, f) => n + (f.shade?.live ? Object.keys(f.shade.live()).length : 0), 0) +
  // A material's derived image (`Material.derive`), bound after the pictures under a perspective camera only.
  materials.filter((m) => m.derive).length;

/**
 * Host mode's test seams for the rect (paint.ts): "ignores-rect" (fault 'host-ignores-rect') keeps the viewport at
 * (0, 0) with no scissor; "frag-at-window" (fault 'host-frag-at-window') leaves `uOrigin` at (0, 0).
 */
export type RectFault = "" | "ignores-rect" | "frag-at-window";

/** How many programs one output keeps (`createShade`): a law that switches one term at two light positions needs four. */
const KEPT_PROGRAMS = 8;

/**
 * `defines`: test-fault `#define` lines for the shade source (paint's test seam). `pictureOnActiveUnit` is the test
 * fault 'picture-on-active-unit': a picture is uploaded on whatever texture unit is active (the sheet's, unit 0, in
 * a draw), not on its own unit, so the first draw after a new material object samples the picture as the sheet.
 * `rectFault`: host mode's rect faults (`RectFault`). `quality`: a host painter's shade, whose sources take `uQuality`
 * (`shadeSource`'s `quality`); each draw sets it from `ShadeInput.quality`, 1 when unset.
 */
export function createShade(gl: WebGL2RenderingContext, float: boolean, finish = true, defines = "", pictureOnActiveUnit = false, restIgnoredBy = "", rectFault: RectFault = "", quality = false, liveBoundOnce = false): Shade {
  // Each slot (an output, a variant of one, a probe kind) keeps the programs it drew with last, newest first, up to
  // KEPT_PROGRAMS. A term switched off and on again (a check, or a page that toggles a light's shadow) then finds its program
  // instead of compiling it again, and a linear or a reduced draw leaves the display programs as they were.
  type Built = { key: string; from: unknown[]; prog: WebGLProgram; loc: (name: string) => WebGLUniformLocation | null };
  const built: Record<string, Built[]> = {};
  let compiles = 0;
  // A field's live images: the keys its first call gave (fixed for the field's life), and under the test fault
  // 'live-bound-once' the first record itself, bound on every later draw whatever the field now holds.
  type LiveRec = Record<string, { tex: WebGLTexture; mips?: boolean }>;
  const liveKeys = new WeakMap<() => LiveRec, string>();
  const liveFirst = new WeakMap<() => LiveRec, LiveRec>();
  const liveOf = (fn: () => LiveRec): LiveRec => {
    const cached = liveBoundOnce ? liveFirst.get(fn) : undefined;
    const rec = cached ?? fn();
    if (liveBoundOnce && !cached) liveFirst.set(fn, rec);
    const keys = Object.keys(rec).join(",");
    const seen = liveKeys.get(fn);
    if (seen === undefined) liveKeys.set(fn, keys);
    else if (seen !== keys) throw new Error("paint-kit: a field's live images changed their keys");
    return rec;
  };
  // Material pictures, uploaded once per `textures` record (a new material object uploads again). `unit` is the
  // texture unit the record's first picture is bound to in this draw. Every upload activates the picture's own unit
  // first: a bare bindTexture binds to the active unit, which in a draw is the sheet's (unit 0) or the direction
  // image's, and would replace it for that one draw (the first after a new material object).
  let pictures = new Map<Record<string, TexImageSource>, Record<string, WebGLTexture>>();
  const picturesOf = (rec: Record<string, TexImageSource>, unit: number) => {
    let t = pictures.get(rec);
    if (t) return t;
    t = {};
    for (const [k, src] of Object.entries(rec)) {
      const tex = gl.createTexture()!;
      if (!pictureOnActiveUnit) gl.activeTexture(gl.TEXTURE0 + unit++);
      gl.bindTexture(gl.TEXTURE_2D, tex);
      // Canvas rows run top down; the shade pass's uv runs bottom up.
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, src);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      t[k] = tex;
    }
    pictures.set(rec, t);
    return t;
  };
  // Pictures of materials and fields no longer drawn are deleted.
  const prunePictures = (materials: Material[], fields: Field[]) => {
    const live = new Set([...materials.flatMap((m) => (m.textures ? [m.textures] : [])), ...fields.flatMap((f) => (f.shade?.textures ? [f.shade.textures] : []))]);
    for (const [rec, t] of pictures) {
      if (live.has(rec)) continue;
      Object.values(t).forEach((tex) => gl.deleteTexture(tex));
      pictures.delete(rec);
    }
  };

  // The program's key is its own text, so nothing that reaches the text can be left out of the key. `from` holds what the
  // text was built from, by reference: a page that draws with the same parts builds no text per draw.
  const ensure = (output: ShadeOutput, materials: Material[], lights: Light[], fields: Field[], rest: boolean, screen: boolean, tilt: boolean, camera: Camera["kind"], air: boolean, probe?: ProbeKind, variant?: ShadeVariant, metric = false): Built => {
    const slot = probe ?? (variant ? `${variant}-${output}` : output);
    const kept = (built[slot] ??= []);
    const chunks = fieldChunks(fields);
    const from = [rest, screen, tilt, camera, air, metric, ...materials.flatMap((m) => [m, m.glsl]), "lights", ...lights.flatMap((l) => [l, l.glsl]), "chunks", ...chunks];
    const use = (b: Built): Built => {
      if (kept[0] !== b) kept.unshift(...kept.splice(kept.indexOf(b), 1));
      return b;
    };
    const same = kept.find((b) => b.from.length === from.length && from.every((v, i) => v === b.from[i]));
    if (same) return use(same);
    const text = programSource(materials, lights, { float, finish, chunks, defines, rest, restIgnoredBy, screen, tilt, output, quality, camera, air, probe, variant, metric });
    const known = kept.find((b) => b.key === text);
    if (known) {
      known.from = from;
      return use(known);
    }
    const prog = program(gl, VS_FULLSCREEN, text);
    const b: Built = { key: text, from, prog, loc: locations(gl, prog) };
    kept.unshift(b);
    for (const old of kept.splice(KEPT_PROGRAMS)) gl.deleteProgram(old.prog);
    compiles++;
    return b;
  };

  // Binds the program and every uniform and texture of one shade draw (the sheet, the clock, the fields' and materials' and
  // lights' own), and returns the first texture unit left free. Both the shade draw and a probe pass go through it, so a
  // probe sees the uniforms the shade pass does.
  const bindUniforms = (prog: WebGLProgram, loc: (name: string) => WebGLUniformLocation | null, i: ShadeInput, rest: boolean): number => {
      const origin = i.rect && rectFault !== "frag-at-window" ? i.rect : { x: 0, y: 0 };
      gl.useProgram(prog);
      // The rest image first, so the active unit after these binds is the same as on a page without one.
      if (rest) bindTexture(gl, loc("uRestTex"), 2, i.sheet.rest!.tex);
      bindTexture(gl, loc("uSheet"), 0, i.sheet.a.tex);
      if (i.sheet.dir) bindTexture(gl, loc("uDirTex"), 1, i.sheet.dir.tex);
      gl.uniform1f(loc("uHasDir"), i.sheet.writesDir ? 1 : 0);
      gl.uniform1f(loc("uHasParam"), i.sheet.dir ? 1 : 0);
      gl.uniform2f(loc("uSheetSize"), i.sheet.w, i.sheet.h);
      if (i.sheetMm !== undefined) gl.uniform1f(loc("uSheetMm"), i.sheetMm);
      gl.uniform2f(loc("uView"), i.width, i.height);
      // The rect's corner in buffer px (pkFrag()): (0, 0) on the standalone path.
      gl.uniform2f(loc("uOrigin"), origin.x, origin.y);
      gl.uniform1f(loc("uTime"), i.time);
      gl.uniform1f(loc("uDetail"), i.detail);
      gl.uniform1f(loc("uSeed"), i.seed);
      gl.uniform1f(loc("uGrain"), i.grain);
      if (i.screen) {
        gl.uniform1f(loc("uScreenCell"), i.screen.cell);
        gl.uniform1f(loc("uScreenAngle"), i.screen.angle);
        gl.uniform3fv(loc("uScreenGround"), i.screen.ground);
        gl.uniform4fv(loc("uScreenSlots"), i.screen.slots);
      }
      gl.uniform1f(loc("uInkOn"), i.inkOn ? 1 : 0);
      gl.uniform3fv(loc("uUp"), i.up);
      if (i.tilt) gl.uniformMatrix3fv(loc("uTilt"), false, i.tilt);
      if (i.faultPointer) gl.uniform2fv(loc("uFaultPointer"), i.faultPointer);
      if (quality) gl.uniform1f(loc("uQuality"), i.quality ?? 1);
      if (i.camera) {
        gl.uniform3fv(loc("uEye"), i.camera.eye);
        gl.uniformMatrix4fv(loc("uInvViewProj"), false, i.camera.invViewProj);
      }
      if (i.faultCamera) {
        gl.uniform3fv(loc("uFaultEye"), i.faultCamera.eye);
        gl.uniformMatrix4fv(loc("uFaultInvViewProj"), false, i.faultCamera.invViewProj);
      }
      if (i.air) gl.uniform2f(loc("uAir"), i.air.density, i.air.metres);
      gl.uniform3fv(loc("uGround"), i.ramp.ground);
      gl.uniform3fv(loc("uInk"), i.ramp.ink);
      gl.uniform3fv(loc("uRamp[0]"), i.ramp.stops.flat());
      let unit = FIRST_PICTURE_UNIT;
      for (const f of i.fields) {
        if (!f.shade) continue;
        const u = f.shade.frame ? { ...f.shade.uniforms, ...f.shade.frame(i.time) } : f.shade.uniforms;
        for (const [k, v] of Object.entries(u)) setUniform(gl, loc(k), v);
        if (f.shade.textures) for (const [k, tex] of Object.entries(picturesOf(f.shade.textures, unit))) bindTexture(gl, loc(k), unit++, tex);
        if (f.shade.live)
          for (const [k, { tex, mips }] of Object.entries(liveOf(f.shade.live))) {
            bindTexture(gl, loc(k), unit++, tex);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mips ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
          }
      }
      i.materials.forEach((m, n) => {
        const base = i.materialUniforms[n] ?? m.uniforms;
        const u = m.frame ? { ...base, ...m.frame(i.time) } : base;
        for (const [k, v] of Object.entries(u)) setUniform(gl, loc(`u_${m.id}_${n}_${k}`), v);
        if (m.textures) for (const [k, tex] of Object.entries(picturesOf(m.textures, unit))) bindTexture(gl, loc(`u_${m.id}_${n}_${k}`), unit++, tex);
      });
      if (i.camera && i.derived)
        i.materials.forEach((m, n) => {
          const tex = i.derived![n];
          if (m.derive && tex) bindTexture(gl, loc(`u_${m.id}_${n}_derived`), unit++, tex);
        });
      i.lights.forEach((l, n) => {
        const u = i.lightUniforms[n] ?? l.uniforms;
        for (const [k, v] of Object.entries(u)) setUniform(gl, loc(`u_${l.id}_${n}_${k}`), v);
      });
      return unit;
  };

  const restOf = (i: ShadeInput) => !!i.sheet.rest && i.sheet.readsRest;
  /** The program one shade draw of `i` uses, built if it is not there yet. */
  const drawnWith = (i: ShadeInput) => ensure(i.output ?? "display", i.materials, i.lights, i.fields, restOf(i), i.screen !== null, i.tilt !== null, i.camera ? "perspective" : "ortho", !!i.air, undefined, i.variant, i.sheetMm !== undefined);

  return {
    build: (i) => void drawnWith(i),
    draw(i) {
      const rest = restOf(i);
      const { prog, loc } = drawnWith(i);
      prunePictures(i.materials, i.fields);
      gl.bindFramebuffer(gl.FRAMEBUFFER, i.target ?? null);
      // Host mode draws into the rect only: viewport and scissor there. The standalone path keeps (0, 0) and no scissor.
      const box = i.rect && rectFault !== "ignores-rect" ? i.rect : null;
      gl.viewport(box ? box.x : 0, box ? box.y : 0, i.width, i.height);
      const cut = i.only ?? (box ? { x: box.x, y: box.y, w: i.width, h: i.height } : null);
      if (cut) {
        gl.enable(gl.SCISSOR_TEST);
        gl.scissor(cut.x, cut.y, cut.w, cut.h);
      }
      bindUniforms(prog, loc, i, rest);
      if (i.variant === "export" || i.variant === "export-tiled") gl.uniform1i(loc("uExportChannel"), i.exportChannel ?? 0);
      if (i.variant === "export-tiled" || i.variant === "reduced-tiled") gl.uniform2f(loc("uExportShift"), i.exportShift ?? 0, i.exportShift ?? 0);
      quad(gl);
      // The scissor is this one draw's: paint-kit's baseline keeps it off (gl-state.ts), so the field passes and
      // the sheet, which fill their own targets from (0, 0), are never cut by it.
      if (cut) gl.disable(gl.SCISSOR_TEST);
    },
    probe(kind, i, input, n, rows, uniforms) {
      const rest = restOf(i);
      const { prog, loc } = ensure("display", i.materials, i.lights, i.fields, rest, i.screen !== null, i.tilt !== null, i.camera ? "perspective" : "ortho", !!i.air, kind, undefined, i.sheetMm !== undefined);
      prunePictures(i.materials, i.fields);
      const unit = bindUniforms(prog, loc, i, rest);
      if (uniforms.t !== undefined) gl.uniform1f(loc("uProbeT"), uniforms.t);
      if (uniforms.foot) gl.uniformMatrix2fv(loc("uProbeF"), false, uniforms.foot);
      // Both images are made on the free unit, so no unit a draw bound is touched; the input is bound last.
      gl.activeTexture(gl.TEXTURE0 + unit);
      const make = (data: Float32Array | null) => {
        const t = gl.createTexture()!;
        gl.bindTexture(gl.TEXTURE_2D, t);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, n, rows, 0, gl.RGBA, gl.FLOAT, data);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        return t;
      };
      const src = make(input);
      const dst = make(null);
      bindTexture(gl, loc("uProbeIn"), unit, src);
      const fbo = gl.createFramebuffer()!;
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, dst, 0);
      const out = new Float32Array(n * rows * 4);
      try {
        if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) throw new Error("paint-kit: the probe's float target is not complete");
        gl.viewport(0, 0, n, rows);
        quad(gl);
        gl.readPixels(0, 0, n, rows, gl.RGBA, gl.FLOAT, out);
      } finally {
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        gl.deleteFramebuffer(fbo);
        gl.bindTexture(gl.TEXTURE_2D, null);
        gl.deleteTexture(src);
        gl.deleteTexture(dst);
      }
      return out;
    },
    compiles: () => compiles,
    dispose() {
      for (const t of pictures.values()) Object.values(t).forEach((tex) => gl.deleteTexture(tex));
      pictures = new Map();
      for (const kept of Object.values(built)) for (const b of kept.splice(0)) gl.deleteProgram(b.prog);
    },
  };
}
