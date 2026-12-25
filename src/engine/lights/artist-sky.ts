// `artistSky`: an artist-set golden-hour sky (Phase 4, bar 15). A surround (`lights.sky`'s slot), so its one radiance
// function `pkSurround` is what the eye sees where a ray misses the plane (`pkSkySeen`), what the haze takes in the view's
// direction (glsl/air.ts `pkHazeLight`), and what the water mirrors (lights/surround.ts `pkSurroundSpread`). Nothing else
// reads a sky colour. The sun's disc stays the sun's (lights/sun.ts).
//
// The radiance toward a unit direction w, with u = dot(w, up), gamma the angle from w to the sun, and a the cosine of the
// azimuth between w and the sun about up:
//   L(w) = Z t + H (1 - t) + W ((1 + a) / 2)^q exp(-u / uW) + C exp(-gamma / gc),   t = 1 - exp(-u / uB),
// for u > 0. Z is the cool zenith, H the horizon haze, W the warm band on the sun's side of the horizon, C the circumsolar
// glow. Each is a named page token (`fromPage({ named })`) scaled to Rec. 709 luminance 1, times its authored strength,
// times `level`; it is read from the palette on every resolve, so the light follows `setPalette` and the colour scheme.
// uB and uW are sines of elevation, q the azimuth power, gc radians.
//
// Below the horizon (`below`):
//   "none"   0, as `lights.sky`.
//   "bounce" a second bounce off the mean (flat) sea: the ray meets water at the cosine c = -u, reflects to the mirrored
//            elevation -u, and reads the sky there times water's Schlick reflectance F = 0.02 + 0.98 (1 - c)^5 (f0 0.02,
//            index 1.33). It meets the sky's own value at u = 0 (F is 1 at grazing) and never exceeds the sky it mirrors.
//            The light then declares the `conserve` law (checks/laws/conserve.ts).
//
// The fill on a face (`pkSurroundFill`) is this L gathered numerically: 32 cosine-weighted directions about the normal (a
// fixed Hammersley set), mean of L, so an even sky of radiance 1 gives 1 as `lights.sky`'s closed form does. The TS twins
// below (`artistRadiance`, `artistGather`) are float64 versions of the two GLSL functions.
//
// The test faults 'conserve-clamp', 'conserve-zero' and 'conserve-mirror-one' (paint.ts TEST_FAULTS) break the "bounce" branch
// of `pkSurround` behind PK_FAULT_CONSERVE_*; the honest text has none of them.
// The test fault 'artist-sky-stale' (paint.ts `TEST_FAULTS`): the light reads the page's named colours at its first
// resolve and keeps them, so a palette change leaves the sky behind.
import { kelvinToLinear, luminance, namedColour, type Ramp, type Vec3 } from "../palette.ts";
import type { Light, Uniforms } from "../types.ts";
import { SURROUND_DIFFUSE, surroundGlsl } from "./surround.ts";

/** A tone: `token` is a key of `fromPage`'s `named`; `strength` scales it after it is set to luminance 1. */
export type Tone = { token: string; strength: number };

export type ArtistSkyOptions = {
  zenith: Tone;
  haze: Tone;
  warm: Tone;
  sol: Tone;
  /** The sun's direction (the same value the page gives `lights.sun`; no light reads another). */
  sun: Vec3;
  /** uB, uW (sines of elevation), q (azimuth power), gc (radians). */
  shape: { uB: number; uW: number; q: number; gc: number };
  /** How bright the sky is: it scales every tone. At least 0. Default 1. */
  level?: number;
  /** 0..1, default 1: how much of its fill (the diffuse term) the sky gives. */
  fill?: number;
  /** 0..1, default 1: how much of its reflection (the spec term) the sky gives. */
  mirror?: number;
  /** What a ray below the horizon reads: "none" (0, default) or "bounce" (header). */
  below?: "none" | "bounce";
};

/** The four tones, resolved: linear colours, luminance 1 times strength times level. */
export type ArtistColours = { zenith: Vec3; haze: Vec3; warm: Vec3; sol: Vec3 };
type Shape = ArtistSkyOptions["shape"];
type Below = "none" | "bounce";

const TONES = ["zenith", "haze", "warm", "sol"] as const;
const SHAPE = ["uB", "uW", "q", "gc"] as const;
const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const share = (v: number | undefined): number => clamp01(v ?? 1);
const lum = luminance;
const dot = (a: readonly number[], b: readonly number[]) => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!;
const len = (a: readonly number[]) => Math.sqrt(dot(a, a));
const norm = (a: readonly number[]): Vec3 => {
  const l = len(a);
  return [a[0]! / l, a[1]! / l, a[2]! / l];
};
const cross = (a: readonly number[], b: readonly number[]): Vec3 => [a[1]! * b[2]! - a[2]! * b[1]!, a[2]! * b[0]! - a[0]! * b[2]!, a[0]! * b[1]! - a[1]! * b[0]!];

/** The options with every default written in, checked: the props the light carries and the twins read. */
function checked(opts: ArtistSkyOptions): Required<ArtistSkyOptions> {
  const bad = (field: string, want: string, got: unknown): never => {
    throw new RangeError(`paint-kit: lights.artistSky's ${field} must be ${want}, got ${typeof got === "object" ? JSON.stringify(got) : String(got)}`);
  };
  for (const k of TONES) {
    const t = opts[k] as Tone | undefined;
    if (t === undefined || t === null || typeof t !== "object") bad(k, "a tone { token, strength }", t);
    if (typeof t!.token !== "string" || t!.token === "") bad(`${k}.token`, "the key of a named page token", t!.token);
    if (!(Number.isFinite(t!.strength) && t!.strength >= 0)) bad(`${k}.strength`, "a finite number at or above 0", t!.strength);
  }
  if (!(Array.isArray(opts.sun) && opts.sun.length === 3 && opts.sun.every(Number.isFinite) && len(opts.sun) > 0)) bad("sun", "a direction [x, y, z] that is not zero", opts.sun);
  if (opts.shape === undefined || opts.shape === null || typeof opts.shape !== "object") bad("shape", "{ uB, uW, q, gc }", opts.shape);
  for (const k of SHAPE) if (!(Number.isFinite(opts.shape[k]) && opts.shape[k] > 0)) bad(`shape.${k}`, "a finite number above 0", opts.shape[k]);
  const level = opts.level ?? 1;
  if (!(Number.isFinite(level) && level >= 0)) bad("level", "a number at or above 0", level);
  for (const k of ["fill", "mirror"] as const) if (opts[k] !== undefined && !Number.isFinite(opts[k])) bad(k, "a number 0..1", opts[k]);
  const below = opts.below ?? "none";
  if (below !== "none" && below !== "bounce") bad("below", '"none" or "bounce"', below);
  return {
    zenith: { ...opts.zenith },
    haze: { ...opts.haze },
    warm: { ...opts.warm },
    sol: { ...opts.sol },
    sun: [...opts.sun] as Vec3,
    shape: { ...opts.shape },
    level,
    fill: share(opts.fill),
    mirror: share(opts.mirror),
    below,
  };
}

/** The four tones read from the ramp's named tokens now: luminance 1, times strength, times level. Throws on a token the page did not name. */
export function artistColours(opts: Pick<ArtistSkyOptions, "zenith" | "haze" | "warm" | "sol" | "level">, ramp: Pick<Ramp, "named">): ArtistColours {
  const level = opts.level ?? 1;
  const one = (t: Tone): Vec3 => {
    const c = namedColour(ramp, t.token);
    const y = lum(c);
    if (!(y > 0)) throw new Error(`paint-kit: lights.artistSky's token "${t.token}" has luminance ${y} (0 or less), so it cannot be set to luminance 1; give it a colour that is not black`);
    return c.map((v) => (v / y) * t.strength * level) as Vec3;
  };
  return { zenith: one(opts.zenith), haze: one(opts.haze), warm: one(opts.warm), sol: one(opts.sol) };
}

/** The radiance of a direction `w` read at elevation `u` (GLSL `pkSkyAbove`). */
function above(c: ArtistColours, s: Shape, sun: Vec3, up: Vec3, w: Vec3, u: number): Vec3 {
  const sd = norm(sun);
  const t = 1 - Math.exp(-u / s.uB);
  const wh = w.map((v, i) => v - u * up[i]!);
  const sh = sd.map((v, i) => v - dot(sd, up) * up[i]!);
  const a = dot(wh, sh) / Math.max(len(wh) * len(sh), 1e-6);
  const g = Math.acos(Math.min(1, Math.max(-1, dot(w, sd))));
  const band = Math.pow(Math.max(0.5 * (1 + a), 0), s.q) * Math.exp(-u / s.uW);
  const glow = Math.exp(-g / s.gc);
  return [0, 1, 2].map((k) => c.zenith[k]! * t + c.haze[k]! * (1 - t) + c.warm[k]! * band + c.sol[k]! * glow) as Vec3;
}

/** The sky's radiance toward `dir`: the float64 twin of GLSL `pkSurround`. `sun` and `up` need not be unit; `dir` is normalised. */
export function artistRadiance(c: ArtistColours, shape: Shape, sun: Vec3, up: Vec3, below: Below, dir: Vec3): Vec3 {
  const w = norm(dir);
  const u = dot(w, up);
  if (u > 0) return above(c, shape, sun, up, w, u);
  if (below !== "bounce") return [0, 0, 0];
  const k = Math.min(1, Math.max(0, -u));
  const F = 0.02 + 0.98 * Math.pow(1 - k, 5);
  const m = w.map((v, i) => v - 2 * u * up[i]!) as Vec3;
  return above(c, shape, sun, up, m, Math.max(-u, 1e-5)).map((v) => F * v) as Vec3;
}

const N = 32;
/** Cosine-weighted Hammersley taps on the unit disc lifted to the hemisphere (local frame, z along the normal), as the GLSL prints them. */
const TAPS: Vec3[] = Array.from({ length: N }, (_, i) => {
  let b = 0,
    f = 0.5,
    k = i;
  while (k > 0) {
    b += f * (k & 1);
    k >>= 1;
    f /= 2;
  }
  const r = Math.sqrt((i + 0.5) / N),
    ph = 2 * Math.PI * b;
  return [r * Math.cos(ph), r * Math.sin(ph), Math.sqrt(Math.max(0, 1 - r * r))].map((v) => Number(v.toFixed(6))) as Vec3;
});

/** The sky's light on a face with unit normal `n`: L over the 32 taps (header): the twin of GLSL `pkSurroundFill`. */
export function artistGather(c: ArtistColours, shape: Shape, sun: Vec3, up: Vec3, below: Below, n: Vec3): Vec3 {
  const tx = norm(Math.abs(n[2]!) < 0.9 ? cross(n, [0, 0, 1]) : cross(n, [1, 0, 0]));
  const ty = cross(n, tx);
  const sum: Vec3 = [0, 0, 0];
  for (const t of TAPS) {
    const d = [0, 1, 2].map((i) => tx[i]! * t[0] + ty[i]! * t[1] + n[i]! * t[2]) as Vec3;
    const l = artistRadiance(c, shape, sun, up, below, d);
    for (let k = 0; k < 3; k++) sum[k] = sum[k]! + l[k]!;
  }
  return sum.map((v) => v / N) as Vec3;
}

export function artistSky(options: ArtistSkyOptions): Light {
  return build(options, { kept: null });
}

/** The light itself. `held` is the fault's first-resolve cache: `with()` hands the same one to the light it rebuilds, so a law's setLight keeps the fault (no module global: two paints do not share it). Unused without the fault. */
function build(options: ArtistSkyOptions, held: { kept: ArtistColours | null }): Light {
  const opts = checked(options);
  const terms = { fill: opts.fill, mirror: opts.mirror };
  const shape = [opts.shape.uB, opts.shape.uW, opts.shape.q, opts.shape.gc];
  // Before the palette is read: an even daylight sky (D65), at each tone's strength. `resolve` replaces it at start.
  const d65 = kelvinToLinear(6504);
  const placeholder = (t: Tone): number[] => d65.map((v) => (v / lum(d65)) * t.strength * opts.level);
  // The test fault 'artist-sky-stale': the named colours are read once, at the first resolve, and kept.
  const stale = (globalThis as { __PAINT_TEST_FAULT?: unknown }).__PAINT_TEST_FAULT === "artist-sky-stale";
  const resolve = (ramp: Ramp): Uniforms => {
    const c = stale ? (held.kept ??= artistColours(opts, ramp)) : artistColours(opts, ramp);
    return { zenith: c.zenith, horizon: c.haze, warm: c.warm, sol: c.sol, sunDir: [...opts.sun], shape, ...terms };
  };
  const taps = TAPS.map((t) => `vec3(${t.map((v) => v.toFixed(6)).join(", ")})`).join(",\n  ");
  return {
    id: "artistSky",
    laws: opts.below === "bounce" ? ["conserve"] : [],
    props: { ...opts },
    surround: true,
    emits: true,
    uniforms: { zenith: placeholder(opts.zenith), horizon: placeholder(opts.haze), warm: placeholder(opts.warm), sol: placeholder(opts.sol), sunDir: [...opts.sun], shape, ...terms },
    resolve,
    with: (p) => build({ ...opts, ...p } as ArtistSkyOptions, held),
    glsl: surroundGlsl({
      decls: /* glsl */ `uniform vec3 u_$_zenith;
uniform vec3 u_$_horizon;
uniform vec3 u_$_warm;
uniform vec3 u_$_sol;
uniform vec3 u_$_sunDir; // not-colour: the sun's direction
uniform vec4 u_$_shape; // not-colour: uB, uW, q, gc
uniform float u_$_fill, u_$_mirror;
// Below the horizon: 1 a second bounce off the mean sea, 0 nothing (header). Written from the options when the factory ran.
#define PK_ART_BOUNCE ${opts.below === "bounce" ? 1 : 0}
// The artist sky's one radiance function (lights/artist-sky.ts header).
vec3 pkSkyAbove(vec3 w, float u) {
  vec3 s = normalize(u_$_sunDir); // not-colour: the sun's direction
  float t = 1.0 - exp(-u / u_$_shape.x);
  vec3 wh = w - u * uUp; // not-colour: w on the horizon plane
  vec3 sh = s - dot(s, uUp) * uUp; // not-colour: the sun on the horizon plane
  float a = dot(wh, sh) / max(length(wh) * length(sh), 1e-6);
  float g = acos(clamp(dot(w, s), -1.0, 1.0));
  return u_$_zenith * t + u_$_horizon * (1.0 - t)
    + u_$_warm * pow(max(0.5 * (1.0 + a), 0.0), u_$_shape.z) * exp(-u / u_$_shape.y)
    + u_$_sol * exp(-g / u_$_shape.w);
}
const vec3 PK_ART_TAPS[${N}] = vec3[${N}](
  ${taps}
); // not-colour: cosine-weighted hemisphere taps`,
      radiance: /* glsl */ `  vec3 w = normalize(dir);
  float u = dot(w, uUp);
  if (u > 0.0) return pkSkyAbove(w, u);
#if PK_ART_BOUNCE
#ifdef PK_FAULT_CONSERVE_CLAMP
  return pkSkyAbove(w, 0.004); // the test fault 'conserve-clamp': the low sky at full radiance, not the mirrored sky times Fresnel
#endif
#ifdef PK_FAULT_CONSERVE_ZERO
  return vec3(0.0); // not-colour: the test fault 'conserve-zero': no sky below the horizon
#endif
  float c = clamp(-u, 0.0, 1.0);
  float k = 1.0 - c;
  float F = 0.02 + 0.98 * k * k * k * k * k;
#ifdef PK_FAULT_CONSERVE_MIRROR_ONE
  F = 1.0; // the test fault 'conserve-mirror-one': the sea mirrors all of the sky
#endif
  vec3 m = w - 2.0 * u * uUp; // not-colour: the ray mirrored off the flat sea
  return F * pkSkyAbove(m, max(-u, 1e-5));
#else
  return vec3(0.0); // not-colour: no sky below the horizon
#endif`,
      radianceAt: /* glsl */ `#ifdef PK_FAULT_SKY_MIRROR_UNSCALED
  // The test fault 'sky-mirror-unscaled': the sky the water mirrors is read at level 1 (its radiance over the declared
  // level), so the reflection ignores the sky's level while the dome and the fill follow it (the sky law's (a), on the pool patch).
  return pkSurround(dir) / max(${opts.level.toExponential(8)}, 1e-6);
#endif
  return pkSurround(dir);`,
      blurAt: /* glsl */ `  // No blurred read: the centre ray (the artist sky is for water that does not blur).
#ifdef PK_FAULT_SKY_MIRROR_UNSCALED
  return pkSurround(r0) / max(${opts.level.toExponential(8)}, 1e-6);
#endif
  return pkSurround(r0);`,
      fill: /* glsl */ `  // L gathered over the half of the sky the face sees, numerically (header).
  vec3 tx = normalize(abs(n.z) < 0.9 ? cross(n, vec3(0.0, 0.0, 1.0)) : cross(n, vec3(1.0, 0.0, 0.0))); // not-colour: a tangent
  vec3 ty = cross(n, tx); // not-colour: the bitangent
  vec3 sum = vec3(0.0); // not-colour: empty sum
  for (int i = 0; i < ${N}; i++) sum += pkSurround(tx * PK_ART_TAPS[i].x + ty * PK_ART_TAPS[i].y + n * PK_ART_TAPS[i].z);
#ifdef PK_FAULT_CONSERVE_FILL_DOUBLE
  return 2.0 * sum / ${N}.0; // the test fault 'conserve-fill-double': the gather counted twice
#endif
  return sum / ${N}.0;`,
      bright: /* glsl */ `  dir = uUp;
  return 3.14159265 * pkSurroundFill(uUp);`,
      diffuse: SURROUND_DIFFUSE,
      fillPainted: null,
    }),
  };
}
