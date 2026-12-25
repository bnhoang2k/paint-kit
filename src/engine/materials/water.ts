// `water`: a pool, seen from above. What lies under the surface (`under`, a picture) is refracted by the water's
// slope: the eye looks straight down, bends at the surface and meets the floor, so the floor wobbles as the waves
// pass. The pool's geometry (the floor's depth, the index of refraction, the pictures' shift and the per-pixel rise)
// is the water field's (`fields.water`), which `lights.throughWater` reads too, so the picture and its caustic lines
// bend at the same depth; `fields.water` must be on the paint. The surface itself is a sharp, faint mirror: its
// normal is the water's, its highlight small, so a light gives glints on the wave faces. Laws: none of its own;
// `lights.throughWater` carries the caustic.
//
// The mirror of the sky (Phase 4 Task 11): the water sets its head-on reflectance `f0` from the field's index of
// refraction, ((n - 1) / (n + 1))^2 (glsl/fresnel.ts `pkF0`: 0.0201 at 1.33), and a full mirror share. The surround
// (`lights.sky`) reflects by Schlick's curve from them; on a page with no surround nothing reads them.
//
// `under` is a tone map, not a colour picture: its red channel is a position on the page's ramp (0 the ground
// token, 1 the ink token, the accents between), so the floor follows the tokens in either scheme and the page never
// writes a colour. Draw it at the canvas's aspect; it is stretched over the canvas and uploaded once per material
// object (repainting the canvas does not reach the GPU: move the floor through the field's floor, shift and rise).
// When the field has a lifted layer (`fields.water({ layer })`), the material draws it over the floor where it
// covers, refracted at the layer's own depth.
//
// `absorb`: the water takes red first with depth (Beer-Lambert, pure water's measured coefficients, glsl/absorb.ts).
// The floor's colour (and the layer's) is scaled per channel by the light kept along its path through the water: the
// refracted view path from the surface down to what the eye meets, plus the light's path down to it, taken straight
// down (builder: the material sees no light's direction, and an overhead light's path is the shortest), in metres
// through the field's `metres`. The pull moves the absorption's colour: the coefficients are mixed by `pull` toward ones
// with the `pullTarget` colour's hue and pure water's mean strength (glsl/absorb.ts `absorbTarget`).
// `paint()` throws a RangeError when `absorb` is set and the water field declares no `metres`. null or unset: no
// absorption, and the page compiles none of it.
//
// `glint` (Phase 4 Task 6; `body` only): the sea's own sun glint in place of the kit's round highlight, ported from the
// experiment's lobe (glsl/ocean.ts GLSL_SEA_GLINT: Gaussian slopes, Smith masking, Schlick Fresnel, no cap). `scale` is its
// overall level (the owner's value by eye, never a default); `glitter` breaks the glint into cells of the footprint's size
// that flicker at `rate` cycles a second and travel downwind at `drift` m/s (default 0), with `density` the coverage at a footprint of 0.006 m^2 and the floor of it, 0.035 density (builder: 15 Hz
// is half of 30 fps, the most a frame rate shows). It compiles only under a perspective camera (the footprint's spread is
// its width), sets `spec` to 1 (the deep body's own lobe is 0.3) and declares the `highlight` law, which under a camera the
// sky law's part (c) judges. `paint()` throws a RangeError when `glint` is set and the paint has no ocean field. null or
// unset: no glint, and the page compiles none of it (`PK_SEA_GLINT`).
//
// `soft`: ripples too small to draw. Their slope variance joins the sample's spread, and the surround is mirrored blurred both
// ways over it (`PK_BLUR_VAR`, lights/surround.ts `pkSurroundBlur`) in place of the single ray or the taps along the view.
//
// Under a perspective camera (Phase 4 Task 28, `PK_CAMERA`) the water is read at the pixel's footprint
// (`pkWater(s.q, uTime, s.foot)`, whose pool provider reads `waterAt(s.q, uTime, pkFootprint())`): waves too fine for it are not drawn, and their slope spread widens the
// highlight with its light kept (SPREAD_GLSL), so far water is rough and bright, not a flat mirror. The same spread
// blurs the sky's reflection and averages its Fresnel (the material hands it on in `pkSlopeSpread`, glsl/footprint.ts;
// lights/sky.ts `pkSurroundSpread` reads it). Under the ortho camera none of it compiles.
import type { Field, Material } from "../types.ts";
import type { PullTarget } from "../spectrum.ts";

export type WaterMaterialOptions = {
  /** The floor, a tone map (see the header); exactly one of `under` and `body`. */
  under?: HTMLCanvasElement;
  /**
   * The deep water's own colour, a ramp position 0..1 (0 the ground token, 1 the ink), drawn where there is no floor to
   * see (`fields.ocean`): the material compiles no floor, layer or refraction code. Exactly one of `under` and `body`.
   */
  body?: number;
  /**
   * How soft the mirror is, 0 (default, a sharp mirror) to 1: ripples too small to draw, as slope variance (1 is
   * WATER_SOFT_VAR per axis). A lamp's reflection then has a bright middle and soft edges, not one flat tone. It blurs
   * every surround's reflection; without a surround it widens only the highlight, under a perspective camera.
   */
  soft?: number;
  /** Depth absorption (glsl/absorb.ts): `pull` 0..1 toward the ramp, `pullTarget` where; null or unset for none. */
  absorb?: { pull: number; pullTarget: PullTarget } | null;
  /**
   * The sea's sun glint (header; `body` only): `scale` above 0, finite; `glitter` (optional) cells lit at random, `density`
   * in (0, 1], `rate` in (0, 15] cycles a second and `drift` (optional, default 0) in [0, 1] m/s downwind. null or unset for none.
   */
  glint?: { scale: number; glitter?: { density: number; rate: number; drift?: number } } | null;
};

/** The glitter's fastest rate, 15 Hz: half of 30 fps (a cell's lit time is 1 / rate, so a faster one is not shown). */
export const GLITTER_MAX_RATE = 15;

// Under a perspective camera (Phase 4 Task 28): the slope spread of the waves the footprint did not draw (Water.v,
// glsl/water.ts waterUndrawn) widens the highlight. The round lobe (shade.ts specLobe) is Blinn-Phong with exponent
// e = mix(8, 128, 1 - rough); read as a Gaussian of the half vector's slope, its variance along each axis is about
// 1 / (e + 2) (the Blinn-Phong to Beckmann match, alpha^2 = 2 / (e + 2), alpha^2 the mean squared slope over both axes).
// A surface whose slopes spread by v.x + v.y more mean squared slope gives the lobe convolved with that spread:
// alpha^2 grows by v.x + v.y, so e' = 2 / alpha'^2 - 2, never under the lobe's widest, 8 (rough 1). m.spec is scaled by
// (e' + 2) / (e + 2), so the lobe's integral, the light the far waves carried, is kept as it widens (builder: the lobe's
// integral over the half vector's slope is about 2 pi / (e + 2)). Round, not streaked: the lobe takes one rough, so the
// spread's two axes are summed. With no spread (every wave drawn, or a still pool) the lobe is left exactly as it was.
const SPREAD_GLSL = `  if (w.spread.x + w.spread.y > 0.0) {
    float e = mix(8.0, 128.0, 1.0 - m.rough);
    float e2 = max(2.0 / (2.0 / (e + 2.0) + w.spread.x + w.spread.y) - 2.0, 8.0);
    m.rough = 1.0 - (e2 - 8.0) / 120.0;
    m.spec *= (e2 + 2.0) / (e + 2.0);
  }`;

const bad = (what: string, v: unknown): never => {
  throw new RangeError(`paint-kit: materials.water ${what}, got ${String(v)}`);
};

/** The slope variance per axis `soft` 1 adds (builder, by eye: an rms tilt of 3.6 degrees). */
export const WATER_SOFT_VAR = 0.004;

/** Checks `soft` and returns the slope variance it adds (0 when unset). */
function softVar(soft: number | undefined): number {
  if (soft === undefined) return 0;
  if (!(Number.isFinite(soft) && soft >= 0 && soft <= 1)) bad("soft is an amount 0..1", soft);
  return soft * WATER_SOFT_VAR;
}

/** Soft water: its variance joins the sample's spread, and the surround is read blurred over the two (lights/surround.ts pkSurroundBlur). */
const SOFT_GLSL = `  w.spread += u_$_soft;
#ifdef PK_BLUR_VAR
  m.blur = 1.0;
  pkBlurVar = w.spread;
#endif
`;

/** Checks `glint` and returns it (null when unset). */
function checkGlint(glint: WaterMaterialOptions["glint"]): NonNullable<WaterMaterialOptions["glint"]> | null {
  if (glint == null) return null;
  if (typeof glint !== "object") bad("glint is { scale, glitter? } or null", JSON.stringify(glint));
  if (!(Number.isFinite(glint.scale) && glint.scale > 0)) bad("glint.scale is a level above 0", glint.scale);
  const g = glint.glitter;
  if (g !== undefined) {
    if (typeof g !== "object" || g === null) bad("glint.glitter is { density, rate }", JSON.stringify(g));
    if (!(Number.isFinite(g.density) && g.density > 0 && g.density <= 1)) bad("glint.glitter.density is a share in (0, 1]", g.density);
    if (!(Number.isFinite(g.rate) && g.rate > 0 && g.rate <= GLITTER_MAX_RATE)) bad(`glint.glitter.rate is in (0, ${GLITTER_MAX_RATE}] cycles a second (half of 30 fps)`, g.rate);
    if (g.drift !== undefined && !(Number.isFinite(g.drift) && g.drift >= 0 && g.drift <= 1)) bad("glint.glitter.drift is a speed in [0, 1] m/s", g.drift);
  }
  return glint;
}

/** The glint's lines in the deep body's `mat_$`: after the mirror, where the experiment set its own lobe's level (`spec` 1, replacing the spread's scaling). */
const GLINT_GLSL = `
#ifdef PK_CAMERA
  m.spec = 1.0; // not-colour: the sea's lobe carries its own level
  m.glint = u_$_glint;
  m.glitD = u_$_glitD;
  m.glitRate = u_$_glitRate;
  m.glitDrift = u_$_glitDrift;
#endif`;

export function water(opts: WaterMaterialOptions): Material {
  if ((opts.under === undefined) === (opts.body === undefined)) bad("takes exactly one of under (a floor) and body (a ramp position)", opts.under === undefined ? "neither" : "both");
  // Foam was removed on 2026-12-03 (no bar ran it): a page that still passes it is told, not silently ignored.
  if ("foam" in opts) bad("has no foam option (removed: no bar ran it)", JSON.stringify((opts as { foam?: unknown }).foam));
  if (opts.glint != null && opts.body === undefined) bad("glint reads the sea: give body, not under", JSON.stringify(opts.glint));
  if (opts.body !== undefined) return deep(opts);
  const absorb = opts.absorb ?? null;
  const soft = softVar(opts.soft);
  if (absorb !== null) {
    if (typeof absorb !== "object") bad("absorb is { pull, pullTarget } or null", JSON.stringify(absorb));
    if (!(Number.isFinite(absorb.pull) && absorb.pull >= 0 && absorb.pull <= 1)) bad("absorb.pull is an amount 0..1", absorb.pull);
    if (absorb.pullTarget !== "nearest" && absorb.pullTarget !== "ground") bad('absorb.pullTarget is "nearest" or "ground"', JSON.stringify(absorb.pullTarget));
  }
  // With absorb the floor (and the layer) is scaled by the light kept along its path; without it the source is the
  // same, byte for byte, as before absorb existed.
  const kept = (path: string) => (absorb ? ` * pkAbsorb(${path}, u_$_pull, int(u_$_target))` : "");
  return {
    id: "water",
    props: { ...opts },
    with: (p) => water({ ...opts, ...p } as WaterMaterialOptions),
    laws: [],
    uniforms: { ...(absorb ? { pull: absorb.pull, target: absorb.pullTarget === "ground" ? 1 : 0 } : {}), ...(soft > 0 ? { soft } : {}) },
    textures: { under: opts.under! },
    ...(absorb ? { absorb: true as const } : {}),
    ...(soft > 0 ? { soft: true as const } : {}),
    glsl: /* glsl */ `
uniform sampler2D u_$_under;${absorb ? "\nuniform float u_$_pull, u_$_target;" : ""}${soft > 0 ? "\nuniform float u_$_soft;" : ""}
MatOut mat_$(Surf s) {
  MatOut m = matBase(s);
#ifdef PK_CAMERA
  WaterSample w = pkWater(s.q, uTime, s.foot);
#else
  WaterSample w = pkWater(s.q, uTime, vec2(0.0));
#endif
  vec2 seen = waterSeen(s.q, w.slope);
  m.albedo = ramp(texture(u_$_under, waterFloorUv(seen)).r)${kept("waterPathMetres(s.q, seen, waterBed(seen))")};
  if (uWaterHasLayer > 0.5) {
    // The field's lifted layer, seen at its own depth, over the floor where it covers and lies above the floor.
${
  absorb
    ? `    vec2 ly = waterLayerSeen(s.q, w.slope);
    vec2 l = waterLayerOver(ly, seen);
    m.albedo = mix(m.albedo, ramp(l.x)${kept("waterPathMetres(s.q, ly, waterLayerDepth())")}, l.y);`
    : `    vec2 l = waterLayerOver(waterLayerSeen(s.q, w.slope), seen);
    m.albedo = mix(m.albedo, ramp(l.x), l.y);`
}
  }
  m.n = normalize(vec3(-w.slope, 1.0)); // not-colour: the water's normal
  m.spec = 0.3;
  m.rough = 0.12;
${soft > 0 ? SOFT_GLSL : ""}#ifdef PK_CAMERA
${SPREAD_GLSL}
  pkSlopeSpread = w.spread;
#endif
#ifdef PK_FAULT_FRESNEL_F0_FIXED
  // The test fault 'fresnel-f0-fixed': the head-on reflectance from a fixed index, 1.5, not the field's.
  m.f0 = pkF0(1.5);
#else
  m.f0 = pkF0(uWaterIor);
#endif
  m.mirror = 1.0;
  return printInk(m, s, 0.0, s.dir);
}
`,
  };
}

/**
 * The water with no floor to see (`body`): its colour the ramp at `body`, its surface the sample's (`pkWater`, the ocean's
 * provider), its highlight, spread and mirror as the pool's. Absorb reads a floor, so it is refused here.
 */
function deep(opts: WaterMaterialOptions): Material {
  const body = opts.body!;
  const soft = softVar(opts.soft);
  if (!(Number.isFinite(body) && body >= 0 && body <= 1)) bad("body is a ramp position 0..1", body);
  const glint = checkGlint(opts.glint);
  if (opts.absorb) bad("absorb reads a floor: give under, not body", JSON.stringify(opts.absorb));
  return {
    id: "water",
    props: { ...opts },
    with: (p) => water({ ...opts, ...p } as WaterMaterialOptions),
    laws: glint ? ["highlight"] : [],
    uniforms: {
      body,
      ...(soft > 0 ? { soft } : {}),
      ...(glint ? { glint: glint.scale, glitD: glint.glitter?.density ?? 0, glitRate: glint.glitter?.rate ?? 0, glitDrift: glint.glitter?.drift ?? 0 } : {}),
    },
    ...(glint ? { glint: true as const } : {}),
    ...(soft > 0 ? { soft: true as const } : {}),
    glsl: /* glsl */ `
uniform float u_$_body;${glint ? "\nuniform float u_$_glint, u_$_glitD, u_$_glitRate, u_$_glitDrift;" : ""}${soft > 0 ? "\nuniform float u_$_soft;" : ""}
MatOut mat_$(Surf s) {
  MatOut m = matBase(s);
#ifdef PK_CAMERA
  WaterSample w = pkWater(s.q, uTime, s.foot);
#else
  WaterSample w = pkWater(s.q, uTime, vec2(0.0));
#endif
  m.albedo = ramp(u_$_body);
  m.n = normalize(vec3(-w.slope, 1.0)); // not-colour: the water's normal
  m.spec = 0.3;
  m.rough = 0.12;
${soft > 0 ? SOFT_GLSL : ""}#ifdef PK_CAMERA
${SPREAD_GLSL}
  pkSlopeSpread = w.spread;
#endif
  m.f0 = pkF0(1.33);
  m.mirror = 1.0;${glint ? GLINT_GLSL : ""}
  return printInk(m, s, 0.0, s.dir);
}
`,
  };
}

/**
 * Throws a RangeError when a material on the paint absorbs (`absorb` set) and the water field declares no `metres`:
 * the path through the water is in metres, and the field's depths are in short-side units. It runs where both are
 * known: `paint()` and `Painter.set` (through paint.ts `check`) and the hook's `setField` (`EngineHandle.setFields`).
 * The water field is the one whose shade chunk defines `waterAt` (as `shadeSource` finds it); with none, the shade
 * pass's own error names `fields.water`.
 */
export function assertAbsorbMetres(materials: readonly Material[], fields: readonly Field[]): void {
  if (!materials.some((m) => m.absorb)) return;
  const pool = fields.find((f) => f.shade && /\bWater waterAt\(/.test(f.shade.glsl));
  if (pool && typeof pool.props?.["metres"] !== "number")
    throw new RangeError("paint-kit: materials.water absorb reads its path in metres: give fields.water a metres (metres per short side of the canvas)");
}

/**
 * Throws a RangeError when a material on the paint has `glint` and the paint has no ocean field: the glint reads the sea's
 * rest point and footprint (`pkSeaP`, `pkSeaFoot`), which only the ocean's chunk gives. The ocean is the field whose shade
 * chunk defines `PK_OCEAN` (as `shadeSource`'s no-floor guard finds it). It runs where `assertAbsorbMetres` does.
 */
export function assertGlintOcean(materials: readonly Material[], fields: readonly Field[]): void {
  if (!materials.some((m) => m.glint)) return;
  if (!fields.some((f) => /#define PK_OCEAN\b/.test(f.shade?.glsl ?? "")))
    throw new RangeError("paint-kit: materials.water glint reads the sea: add fields.ocean to the paint");
}
