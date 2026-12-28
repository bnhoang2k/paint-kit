// The surround's shared terms (Phase 4 Task 31, driver's ruling 1). A surround (`Light.surround`: `lights.sky`,
// `lights.studio`) is light that arrives from every direction. Each surround defines only its own radiance and its own
// fill, in GLSL:
//   vec3 pkSurround(vec3 dir)           the radiance seen from the sheet's centre along a unit direction (the haze, the
//                                       fill and the visible sky read it);
//   vec3 pkSurroundAt(vec3 p, vec3 dir) the radiance seen from the sheet point p (short-side units, the sheet's frame,
//                                       p.z = 0) along dir: the reflection reads it. A surround with no parallax (the
//                                       sky, at infinity) returns pkSurround(dir);
//   vec3 pkSurroundFill(vec3 n)         its radiance gathered over the half of it a face with unit normal n sees,
//                                       cosine-weighted, over pi;
//   uniform float u_$_fill, u_$_mirror  the two terms' shares (0..1).
// This chunk adds what every surround shares, after those: the visible surround under a perspective camera
// (`pkSkySeen`), the reflection averaged over the slope spread (`pkSurroundSpread`) and the light function
// (`light_$`): the diffuse is `fill` x pkSurroundFill(n); the spec is `mirror` x the material's mirror share x
// Schlick's curve x the surround's radiance in the mirror direction from the pixel's sheet point. The faults that break
// a shared term live here (fresnel-constant, fresnel-exponent, fresnel-albedo, fill-shadowed, fill-gobo-shadowed); a
// fault that reads one surround's own colours stays in that surround's file.
//
// The TS side (`surroundOf`, `surroundAt`) lives in lights/surround-twin.ts, which imports sky.ts and studio.ts; this file
// imports neither, so sky.ts and studio.ts import its GLSL with no cycle.
//
// The roughness blur (Phase 4 Task 32, driver's ruling 1; in closed form since part C). A rough glossy slot does not mirror the surround sharp: its
// reflection is the surround averaged over the same lobe its highlight uses (shade.ts `specLobe`), so one roughness sets
// one width for both. A material opts in per pixel with `MatOut.blur` (0 in matBase: every material that sets
// none keeps the single ray, as water does unless it is `soft`; 1 blurs by `rough`, or by soft water's own slope variance
// `pkBlurVar`, under PK_BLUR_VAR; printInk takes it toward 1 by the ink). The branch compiles only under
// PK_SURROUND_BLUR, which shadeSource defines when a page has a surround and a material that sets `m.blur` or prints ink.
//   The reflection a light at unit direction l would make is specLobe's lobe D(l) (its highlight), so the reflection of
// the surround is R = integral of F(h.v) L(l) D(l) dl / integral of D(l) dl over the directions in front of the surface
// (n.l > 0: a surface mirrors nothing from behind itself, as the streaked branch's step says), with h = normalize(l + v)
// the facet that mirrors l to the eye and F Schlick's curve on that facet (Fresnel averaged with the same normals, as
// pkSurroundSpread does). The weights are normalised, so a surround of even radiance L reads mean(F) L whatever the
// width: the summed light is kept (spec 33).
//   The reference: part A's taps (`surroundBlur`, TS only, unit tests; never compiled into a page). Write the facet by
// its slopes s = (s1, s2) in a frame (t, b) about n: h = normalize(n + s1 t + s2 b). Then dl = 4 (h.v) dh and
// dh = ds / (1 + |s|^2)^(3/2), so R = integral of F L D (h.v) (1 + |s|^2)^(-3/2) ds over the same without F L, read at
// SURROUND_BLUR_TAPS fixed points of a unit 2D Gaussian (`blurTaps`: equal-probability ring midpoints at the golden
// angle), each weighed by the lobe over that Gaussian times the two Jacobians, a tap facing away or into the surface 0,
// each read through `pkSurroundAtCone`'s twin (studioRadiance's `cone`). test/unit/reflect.test.ts holds the taps against
// a brute-force integral over the sphere. The page reads the closed form below instead: 128 taps cost 9.6 ms of GPU time
// per frame on the reflect page (M2 Max, 1536 x 1152).
//   The lobe as a Gaussian in slope.
//   - The streaked lobe (aniso > 0): D = exp(-(ht^2 + hb^2) / hn^2) with ht = h.t / ax, hb = h.b / ay, hn = h.n, which is
//     exactly exp(-(s1^2 / ax^2 + s2^2 / ay^2)): a Gaussian in slope with sigma (ax, ay) / sqrt(2), its frame specLobe's
//     (t along the turned grain, b = n x t).
//   - The round lobe (aniso 0): D = (n.h)^e = (1 + |s|^2)^(-e/2), e = mix(8, 128, 1 - rough), the cos^e of the half-angle.
//     It matches exp(-e |s|^2 / 2) to second order at the mirror direction, so sigma = 1 / sqrt(e) on both axes. With the
//     Jacobians (h.v)(1 + |s|^2)^(-3/2) (head-on, (1 + |s|^2)^(-2)) the slope density is (1 + |s|^2)^(-(e + 4) / 2),
//     whose variance per axis is exactly 1 / e: the Gaussian keeps the lobe's variance and drops its heavier tails. The
//     frame is any one about n (t = normalize(a x n), a = +z, or +x when n is within 2.6 degrees of z).
//   The ray as a Gaussian. The mirror ray moves twice the facet's angle: to first order in s, l = r0 + dl with
//   dl = 2 ((n.v) ds + (ds.v) n), ds = s1 t + s2 b. So the ray is r0 + x1 g1 + x2 g2, (x1, x2) a unit 2D Gaussian,
//   g1 = 2 sigma1 ((n.v) t + (t.v) n) and g2 likewise along b, each with its part along r0 taken out (it does not turn the
//   ray). Head-on |g| = 2 sigma: the ray's angular sigma is twice the slope's.
//   The read, once per pixel (`pkSurroundBlurAt`, the surround's own): the surround's mean over that Gaussian ray.
//   - The sky (lights/sky.ts): its radiance is a clamped gradient in u = dot(dir, up), so its mean is closed with u as a
//     Gaussian (`pkBlurUp`): sigma_u = |(g1.up, g2.up)| (first order), mean u0 exp(-(|g1|^2 + |g2|^2) / 2) (exact along one
//     great circle, E[cos(a + x)] = cos(a) exp(-sigma^2 / 2) for x ~ N(0, sigma^2); its second order is the unit vector's
//     pull toward the horizon). `pkBlurGradient` is then H P(0 < u < 1) + (Z - H) E[u; 0 < u < 1] + Z P(u > 1), with
//     Phi and its density phi at the two clamps u = 0 and u = 1.
//   - The studio (lights/studio.ts): the walls by Phi(mu / sigma_u), the chance the ray is above the horizon; each panel's
//     change to the wall (P_k - W) by its cover, the Gaussian ray carried onto the panel's face (linear: the hit's move
//     t (g - r0 (d.g) / (d.r0)) per unit coordinate), projected onto the panel's two axes, each variance plus the soft
//     edge's, and the cover the product of two differences of Phi. The panels are summed, not mixed one over another:
//     exact for panels that do not overlap (the studio pages' panels do not).
//   - Phi is Abramowitz and Stegun 7.1.26's erf (|error| under 1.5e-7).
//   Fresnel is read once, at the mirror direction (Schlick at n.v), not per facet. Against part A's per-tap Fresnel on the
//   reflect page (head-on, tilts of 6 degrees, f0 0.04 to 0.14) the image's sum moves by under 0.002% and its centroid,
//   move and width by under 0.004 px; at grazing views a wide lobe's facets see a steeper Fresnel and this reads lower.
//   The bound against the taps. The unit rows (test/unit/reflect.test.ts) hold the strip row at 128 taps (summed light
//   1%, width 5%, any point 9%) and the studio room on a 20 x 12 grid; the figures below, against 1024 taps and a
//   40 x 25 grid, come from part C's report run (its numbers), not from a unit row:
//   - reflect page, the panel's image on each strip (roughness 0.1, 0.4, 0.7) at tilts [0, -6] and [0, 6], against 1024
//     taps: summed light within 0.6%; width 4.7 to 7.7% narrower (1.8 to 4.8 px); any point within 7.5% of the peak
//     (128 taps against 1024: up to 8.5%). The move between the tilts is mirrorShift's 76.53 px within 0.03 px, where
//     the taps move 3.2 to 6.4 px further: the linear ray drops the tangent's stretch on the far side of the band.
//   - studio page room, head-on, a 40 x 25 grid of sheet points, against 1024 taps, as a share of f0 x the brightest
//     panel: round lobes within 3%, a streak along a panel's axis within 5.1%, a streak at 45 degrees to the panels' axes
//     within 15.2%. Summed over the grid: 1.4 to 2.2% high for round lobes up to roughness 0.6, 12% low at roughness 1,
//     4.8% low for the streak along the axis.
//   - the sky, every channel: within 5.4% for roughness up to 0.7 and views up to 40 degrees; up to 10.4% at 70 degrees;
//     at roughness 1 (the ray spread +-40 degrees, where the linear ray and the Gaussian's tails fail) up to 19% at 40
//     degrees and 48% at 70 degrees near the horizon, where the taps also drop rays into the surface. That limit is stated,
//     not fixed. The limit is the slope spread sigma, not the roughness: about 0.15 validated (a round lobe at roughness
//     0.7: exponent 44, sigma = 1 / sqrt 44), about 0.35 failing (roughness 1: exponent 8). A streaked lobe reaches it at
//     modest roughness: sigma = rough (1 + aniso) / sqrt 2 along the grain. The reflect page's sheen strips (sigma up to
//     0.148) and ink (0.5) blur inside it. One page blurs a little past it: bar 10's varnished card face under its studio (paper's
//     varnish, VARNISH_ROUGH 0.75: exponent 38, sigma 1 / sqrt 38 = 0.162), past the validated 0.15 and well under the
//     failing 0.35. The figures above give no error at 0.162: they bracket it, between roughness 0.6 to 0.7 (the room
//     summed 1.4 to 2.2% high, the sky within 5.4%) and roughness 1 (the room summed 12% low, the sky up to 19% at 40
//     degrees). So its error is not measured, and it is one to measure, against 1024 taps on bar 10's room, as is bar
//     02's denim teeth (sheen roughness 0.28, anisotropy 0.5, sigma 0.30) before they get a surround.
//   Lobe axes against panel axes: the cover projects the hit's covariance onto the panel's two axes and drops their
//   correlation rho. It is exact for a round lobe seen square (an even covariance), and where the lobe's axes are the
//   panel's; otherwise its worst error is at a panel's corner, asin(rho) / (2 pi) of the panel's light (the bivariate
//   normal's quadrant probability, 1/4 + asin(rho) / (2 pi), against the product's 1/4): 0.083 at rho 0.5, 0.25 as rho
//   goes to 1. Along an edge far from the corners it is exact.
//   No ray is dropped for going into the surface (the taps' n.l <= 0): a lobe that reaches the surface's horizon reads
//   the surround there by the Gaussian's tail, a limit at grazing views (above).
// The blur's faults live here: 'reflect-unkept' (the Gaussian's normalisation dropped: the read scaled by the lobe's slope
// area 2 pi sigma1 sigma2), 'reflect-fixed' (the blur reads the untilted normal), 'reflect-half-tilt' (a normal turned half as far), 'reflect-with-tilt' (the ray's sideways
// part flipped); 'reflect-painted' paints the blurred reflection into the surface's colour in the shade pass (shade.ts,
// after the tilt), as 'fresnel-albedo' does.
//
// The surround's brightest direction (ruling 4): each surround defines, under PK_GRATING only,
//   vec3 pkSurroundBright(out vec3 dir)  one unit direction and the light from it, resolved from its colours;
// foil's grating share reads it as a light (below, and lights/sky.ts and lights/studio.ts say which direction each takes).

import type { Vec3 } from "../palette.ts";
import { schlick } from "../glsl/fresnel.ts";
import { FOIL_ZERO_ORDER } from "../materials/foil.ts";

/**
 * The reference taps' count (header; TS only since part C). Chosen by convergence on the TS twin (`surroundBlur`) with
 * the studio page's room and a sheen strip's lobes: see test/unit/reflect.test.ts and the Task 32 part A report.
 */
export const SURROUND_BLUR_TAPS = 128;
/** The golden angle, radians: the tap spiral's turn (shade.ts `frostTap`'s). */
const GOLDEN = 2.39996323;

/** The blur's taps (header): `n` points of a unit 2D Gaussian, the midpoints of n equal-probability rings at the golden angle. */
export function blurTaps(n = SURROUND_BLUR_TAPS): [number, number][] {
  return Array.from({ length: n }, (_, j) => {
    const r = Math.sqrt(-2 * Math.log(1 - (j + 0.5) / n));
    return [r * Math.cos(j * GOLDEN), r * Math.sin(j * GOLDEN)] as [number, number];
  });
}

/**
 * A highlight's lobe as the blur reads it: MatOut's `rough` and `aniso`, the grain (`tdir`, turned by the tilt) in the
 * room's frame, and MatOut's `blurRough` (the blur's own width where a material sets one, paper's varnish; the round
 * lobe reads it in place of `rough`, as `pkSurroundBlur` does; unset or below 0, `rough`).
 */
export type BlurLobe = { rough: number; aniso: number; grain: Vec3; blurRough?: number };

const dot3 = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross3 = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm3 = (a: Vec3): Vec3 => {
  const l = Math.hypot(a[0], a[1], a[2]);
  return [a[0] / l, a[1] / l, a[2] / l];
};

/**
 * The lobe's frame and slope widths (header), the GLSL `pkSurroundBlur`'s own: round, any frame about n and 1 / sqrt(e),
 * e = mix(8, 128, 1 - r) with r the lobe's blurRough where set (0 or above), else its rough; streaked, specLobe's frame
 * and (ax, ay) / sqrt(2). The reflect law's fit reads its widths (checks/laws/reflect.ts `blurSlopeSigma`).
 */
export function blurFrame(n: Vec3, lobe: BlurLobe): { t: Vec3; b: Vec3; sig: [number, number]; e: number | null } {
  if (lobe.aniso <= 0) {
    const r = lobe.blurRough !== undefined && lobe.blurRough >= 0 ? lobe.blurRough : lobe.rough;
    const e = 8 + (128 - 8) * (1 - r);
    const a: Vec3 = Math.abs(n[2]) < 0.999 ? [0, 0, 1] : [1, 0, 0];
    const t = norm3(cross3(a, n));
    return { t, b: cross3(n, t), sig: [1 / Math.sqrt(e), 1 / Math.sqrt(e)], e };
  }
  const g = lobe.grain;
  const gn = dot3(g, n);
  const t = norm3([g[0] - n[0] * gn + 1e-6, g[1] - n[1] * gn + 1e-6, g[2] - n[2] * gn + 1e-6]);
  const ax = Math.max(lobe.rough * (1 + lobe.aniso), 0.02);
  const ay = Math.max(lobe.rough * (1 - 0.9 * lobe.aniso), 0.02);
  return { t, b: cross3(n, t), sig: [ax / Math.SQRT2, ay / Math.SQRT2], e: null };
}

/** specLobe's lobe (shade.ts) for a light at unit `l`, before m.spec and the light: the blur's weight on the sphere, with the ray in front of the surface. */
export function lobeAt(n: Vec3, v: Vec3, l: Vec3, lobe: BlurLobe): number {
  if (!(dot3(n, l) > 0)) return 0;
  const h = norm3([l[0] + v[0], l[1] + v[1], l[2] + v[2]]);
  const f = blurFrame(n, lobe);
  if (f.e !== null) return Math.pow(Math.max(dot3(n, h), 0), f.e);
  const hn = Math.max(dot3(h, n), 1e-3);
  const ax = f.sig[0] * Math.SQRT2;
  const ay = f.sig[1] * Math.SQRT2;
  const ht = dot3(h, f.t) / ax;
  const hb = dot3(h, f.b) / ay;
  return Math.exp(-(ht * ht + hb * hb) / (hn * hn));
}

/**
 * The blurred reflection (header), the TS twin of GLSL `pkSurroundBlur`: the surround `L` (a unit direction to a
 * radiance) averaged over the lobe about the mirror of unit `v` in unit `n`, each tap by Schlick's curve on its own
 * facet, the weights normalised. `taps` defaults to SURROUND_BLUR_TAPS of `blurTaps`.
 */
export function surroundBlur(L: (dir: Vec3, cone: number) => Vec3, n: Vec3, v: Vec3, lobe: BlurLobe, f0: number, taps = blurTaps()): Vec3 {
  const f = blurFrame(n, lobe);
  const area = (2 * Math.PI * f.sig[0] * f.sig[1]) / taps.length;
  const sum: Vec3 = [0, 0, 0];
  let wsum = 0;
  for (const [x1, x2] of taps) {
    const s1 = x1 * f.sig[0];
    const s2 = x2 * f.sig[1];
    const ss = s1 * s1 + s2 * s2;
    const h = norm3([n[0] + s1 * f.t[0] + s2 * f.b[0], n[1] + s1 * f.t[1] + s2 * f.b[1], n[2] + s1 * f.t[2] + s2 * f.b[2]]);
    const hv = dot3(h, v);
    if (!(hv > 0)) continue;
    const l: Vec3 = [2 * hv * h[0] - v[0], 2 * hv * h[1] - v[1], 2 * hv * h[2] - v[2]];
    if (!(dot3(n, l) > 0)) continue;
    const jac = hv * Math.pow(1 + ss, -1.5);
    const w = f.e !== null ? jac * Math.exp(0.5 * (x1 * x1 + x2 * x2) - 0.5 * f.e * Math.log(1 + ss)) : jac;
    const c = L(l, Math.sqrt(4 * jac * area * Math.exp(0.5 * (x1 * x1 + x2 * x2))));
    const k = w * schlick(f0, hv);
    sum[0] += k * c[0];
    sum[1] += k * c[1];
    sum[2] += k * c[2];
    wsum += w;
  }
  return wsum > 0 ? [sum[0] / wsum, sum[1] / wsum, sum[2] / wsum] : [0, 0, 0];
}

/** The standard normal's CDF Phi (header), from Abramowitz and Stegun 7.1.26's erf (|error| under 1.5e-7): the twin of GLSL `pkPhi`. */
export function phi(x: number): number {
  const z = Math.abs(x) / Math.SQRT2;
  const t = 1 / (1 + 0.3275911 * z);
  const y = 1 - ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-z * z);
  return 0.5 + 0.5 * Math.sign(x) * y;
}
/** The standard normal's density phi (header): the twin of GLSL `pkPdf`. */
export const gaussPdf = (x: number): number => Math.exp(-0.5 * x * x) / Math.sqrt(2 * Math.PI);

/**
 * The blurred ray as a Gaussian (header): the mirror ray `r0` and its moves `g1`, `g2` per unit of the lobe's two
 * Gaussian coordinates (the slope sigma along t and b, times the mirror map's derivative, perpendicular to r0), so the
 * ray is r0 + x1 g1 + x2 g2 with (x1, x2) a unit 2D Gaussian. The twin of the head of GLSL `pkSurroundBlur`.
 */
export type BlurRay = { r0: Vec3; g1: Vec3; g2: Vec3; sig: [number, number] };
export function blurRay(n: Vec3, v: Vec3, lobe: BlurLobe): BlurRay {
  const f = blurFrame(n, lobe);
  const nv = dot3(n, v);
  const r0: Vec3 = [2 * nv * n[0] - v[0], 2 * nv * n[1] - v[1], 2 * nv * n[2] - v[2]];
  const move = (a: Vec3, s: number): Vec3 => {
    const av = dot3(a, v);
    const d: Vec3 = [2 * s * (nv * a[0] + av * n[0]), 2 * s * (nv * a[1] + av * n[1]), 2 * s * (nv * a[2] + av * n[2])];
    const k = dot3(r0, d);
    return [d[0] - k * r0[0], d[1] - k * r0[1], d[2] - k * r0[2]];
  };
  return { r0, g1: move(f.t, f.sig[0]), g2: move(f.b, f.sig[1]), sig: f.sig };
}

/** The blurred ray's cosine to up as a Gaussian (header): its mean, pulled toward the horizon by exp(-spread / 2), and its sigma. The twin of GLSL `pkBlurUp`. */
export function blurUp(r: BlurRay, up: Vec3): { mu: number; su: number } {
  const spread = dot3(r.g1, r.g1) + dot3(r.g2, r.g2);
  return { mu: dot3(r.r0, up) * Math.exp(-0.5 * spread), su: Math.max(Math.hypot(dot3(r.g1, up), dot3(r.g2, up)), 1e-6) };
}

/**
 * The mean of a clamped gradient over u ~ N(mu, su^2) (header): 0 below u = 0, H + (Z - H) u on [0, 1], Z above 1. The
 * twin of GLSL `pkBlurGradient`: the sky's blur, and with H = Z the studio's walls.
 */
export function blurGradient(mu: number, su: number, H: Vec3, Z: Vec3): Vec3 {
  const a = -mu / su;
  const b = (1 - mu) / su;
  const mid = phi(b) - phi(a);
  const um = mu * mid + su * (gaussPdf(a) - gaussPdf(b));
  const top = 1 - phi(b);
  return [0, 1, 2].map((k) => H[k]! * mid + (Z[k]! - H[k]!) * um + Z[k]! * top) as Vec3;
}

/**
 * The blurred reflection in closed form (header), the TS twin of GLSL `pkSurroundBlur`: Schlick's curve once at the
 * mirror direction times the surround's own closed read of the blurred ray (`at`: sky.ts `skyBlur`, studio.ts `studioBlur`).
 */
export function surroundBlurClosed(at: (r: BlurRay) => Vec3, n: Vec3, v: Vec3, lobe: BlurLobe, f0: number): Vec3 {
  const F = schlick(f0, dot3(n, v));
  const c = at(blurRay(n, v, lobe));
  return [F * c[0], F * c[1], F * c[2]];
}

/**
 * The Gaussian helpers the surrounds' closed blur reads (header), under PK_SURROUND_BLUR: Phi, its density, the blurred
 * ray's cosine to up and the clamped gradient's mean. Each surround puts this before its own `pkSurroundBlurAt`.
 */
const BLUR_GAUSS = /* glsl */ `// The standard normal's CDF from Abramowitz and Stegun 7.1.26's erf (lights/surround.ts, header).
vec4 pkPhi(vec4 x) { // not-colour: four arguments at once
  vec4 z = abs(x) * 0.70710678; // not-colour: erf's argument
  vec4 t = 1.0 / (1.0 + 0.3275911 * z); // not-colour: the series variable
  vec4 y = 1.0 - ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * exp(-z * z); // not-colour: erf(|z|)
  return 0.5 + 0.5 * sign(x) * y;
}
float pkPhi(float x) { return pkPhi(vec4(x)).x; } // not-colour: one argument
float pkPdf(float x) { return 0.39894228 * exp(-0.5 * x * x); }
// The blurred ray's cosine to up: its mean (pulled toward the horizon by exp(-spread / 2): header) and sigma.
void pkBlurUp(vec3 r0, vec3 g1, vec3 g2, out float mu, out float su) { // not-colour: directions
  mu = dot(r0, uUp) * exp(-0.5 * (dot(g1, g1) + dot(g2, g2)));
  su = max(length(vec2(dot(g1, uUp), dot(g2, uUp))), 1e-6);
}
// The mean of the gradient H + (Z - H) u, clamped to 0 below u = 0 and to Z above u = 1, over u ~ N(mu, su^2).
vec3 pkBlurGradient(float mu, float su, vec3 H, vec3 Z) {
  float a = -mu / su;
  float b = (1.0 - mu) / su;
  vec4 p = pkPhi(vec4(a, b, 0.0, 0.0)); // not-colour: Phi at the two clamps
  float mid = p.y - p.x;
  float um = mu * mid + su * (pkPdf(a) - pkPdf(b));
  return H * mid + (Z - H) * um + Z * (1.0 - p.y);
}
`;

/** The blur's GLSL (header), under PK_SURROUND_BLUR: `pkSurroundBlur`, after pkSurroundAt, the surround's pkSurroundBlurAt and SURROUND_P. */
const SURROUND_BLUR = (): string =>
  // No leading newline: with PK_SURROUND_BLUR not defined the preprocessed text is the text before the blur, line for line.
  /* glsl */ `#ifdef PK_SURROUND_BLUR
// The surround averaged over the highlight's own lobe about the mirror ray, in closed form (lights/surround.ts, header):
// the ray as a Gaussian (r0, g1, g2), read once by the surround's own pkSurroundBlurAt, by Schlick's curve at the mirror
// direction.
vec3 pkSurroundBlur(Surf s, MatOut m) {
  vec3 n = s.n; // not-colour: the lit normal
#if defined(PK_FAULT_REFLECT_FIXED) && defined(PK_TILT)
  // The test fault 'reflect-fixed': the blur reads the untilted normal, so the reflection holds still as the card tips.
  n = transpose(uTilt) * n;
#endif
#if defined(PK_FAULT_REFLECT_HALF_TILT) && defined(PK_TILT)
  // The test fault 'reflect-half-tilt': the blur reads a normal turned half as far as the tilt, so the reflection moves
  // the right way by about half (it passes (a)'s direction test and fails its shift test).
  n = normalize(mix(n, transpose(uTilt) * n, 0.5)); // not-colour: the half-turned normal
#endif
  vec3 v = s.view; // not-colour: toward the eye
  vec3 t; // not-colour: the lobe's frame
  vec2 sig; // not-colour: the lobe's slope widths
  if (m.aniso <= 0.0) {
    vec3 a = abs(n.z) < 0.999 ? vec3(0.0, 0.0, 1.0) : vec3(1.0, 0.0, 0.0); // not-colour: a helper axis
    t = normalize(cross(a, n));
    // The blur's own width where the material sets one (MatOut.blurRough, paper's varnish), else the highlight's rough.
    sig = vec2(inversesqrt(mix(8.0, 128.0, 1.0 - (m.blurRough < 0.0 ? m.rough : m.blurRough))));
#ifdef PK_BLUR_VAR
    // Soft water (materials.water soft) gives its own slope variance along the sheet's x and y, in a frame about them.
    if (pkBlurVar.x > 0.0) {
      t = normalize(vec3(1.0, 0.0, 0.0) - n * n.x); // not-colour: the sheet's x axis on the facet
      sig = sqrt(pkBlurVar);
    }
#endif
  } else {
    vec3 g = vec3(m.tdir, 0.0); // not-colour: the grain in the sheet's plane
#ifdef PK_TILT
    g = uTilt * g; // the grain turns with the card, as specLobe's
#endif
    t = normalize(g - n * dot(g, n) + 1e-6);
    sig = vec2(max(m.rough * (1.0 + m.aniso), 0.02), max(m.rough * (1.0 - 0.9 * m.aniso), 0.02)) * 0.70710678;
  }
  vec3 b = cross(n, t); // not-colour: the frame's second axis
  float nv = dot(n, v);
  vec3 r0 = reflect(-v, n); // not-colour: the mirror ray
  // The ray's move per unit of each Gaussian coordinate: twice the facet's slope through the mirror map, across r0.
  vec3 g1 = 2.0 * sig.x * (nv * t + dot(t, v) * n); // not-colour: a direction's move
  vec3 g2 = 2.0 * sig.y * (nv * b + dot(b, v) * n); // not-colour: a direction's move
  g1 -= r0 * dot(r0, g1);
  g2 -= r0 * dot(r0, g2);
#ifdef PK_FAULT_REFLECT_WITH_TILT
  // The test fault 'reflect-with-tilt': the ray's sideways part flipped, so the reflection slides with the tilt.
  r0 = vec3(-r0.xy, r0.z); // not-colour: a direction
  g1 = vec3(-g1.xy, g1.z); // not-colour: a direction's move
  g2 = vec3(-g2.xy, g2.z); // not-colour: a direction's move
#endif
  vec3 c = pkSchlick(m.f0, nv) * pkSurroundBlurAt(pkSurroundP(s), r0, g1, g2);
#ifdef PK_FAULT_REFLECT_UNKEPT
  // The test fault 'reflect-unkept': the Gaussian's normalisation dropped, the read scaled by the lobe's slope area
  // (2 pi sig.x sig.y, the unnormalised integral of exp(-|s|^2 / 2 sig^2)), so the summed light grows with the width.
  c *= 6.2831853 * sig.x * sig.y;
#endif
  return c;
}
#ifdef PK_FAULT_REFLECT_PAINTED
// The test fault 'reflect-painted': the blurred reflection, by the material's mirror and blur shares, added to the
// surface's colour (the shade pass calls this after the tilt), so it stays with the surround's mirror at 0.
vec3 pkReflectPainted(Surf s, MatOut m) { return m.albedo + m.mirror * m.blur * pkSurroundBlur(s, m); }
#endif
#endif
`;

/** The sheet point the reflection reads the surround from: s.q on the plane z = 0 (short-side units, the sheet's frame). */
const SURROUND_P = /* glsl */ `
vec3 pkSurroundP(Surf s) { return vec3(s.q, 0.0); } // not-colour: the sheet point, short-side units
`;

/** The visible surround: what the eye sees along a ray that misses the plane (PK_SKY_SEEN, perspective only). */
const SURROUND_SEEN = /* glsl */ `
#ifdef PK_SKY_SEEN
// The visible sky: what the eye sees along a ray that misses the plane, the surround's radiance toward the eye's ray
// (the view's reverse) from the sheet's centre. The surround emits it: no light lights it and no material draws it.
// The shade pass draws that pixel opaque with this light alone, added after the coverage mix (Light.emits, pkEmit).
vec3 pkSkySeen(Surf s) { return pkSurround(-s.view); }
#ifdef PK_FAULT_SKY_ALBEDO
// The test fault 'sky-albedo': the sky drawn as a surface colour under the ambient light (the blind page's
// construction). Where a ray misses the plane, main() paints the sky's radiance into the surface's colour and lights it
// with this sum of every lights.ambient's light (shade.ts \`shadeSource\` adds to it), so the sky follows the ambient's
// level (the sky law's (b)). Declared with the visible sky, so every surround (lights.sky, lights.artistSky, lights.studio) compiles it.
vec3 pkSkyAmbient = vec3(0.0); // not-colour: empty light sum
#endif
#endif
`;

/** The default diffuse: the surround's fill, scaled by its share. A surround may pass its own block (its faults). */
export const SURROUND_DIFFUSE = /* glsl */ `  r.diffuse = vec3(0.0); // not-colour: a fill of 0 gathers nothing
  if (u_$_fill > 0.0) r.diffuse = u_$_fill * pkSurroundFill(s.n);
`;

/**
 * The shared terms, after the surround's own GLSL: the fault 'fresnel-albedo', the reflection under a perspective
 * camera, and the light function. `diffuse` is the GLSL that sets r.diffuse.
 */
export const surroundTerms = (diffuse: string): string => /* glsl */ `${SURROUND_P}${SURROUND_BLUR()}
#ifdef PK_FAULT_FRESNEL_ALBEDO
// The test fault 'fresnel-albedo': the surround in the mirror direction is painted into the surface's colour by
// Schlick's curve (the shade pass calls this after the tilt), so it stays with the surround's mirror at 0 (the mirror
// law's (b)); the surround's own reflection below is left as it is.
vec3 pkFresnelAlbedo(Surf s, MatOut m) {
  return mix(m.albedo, pkSurroundAt(pkSurroundP(s), reflect(-s.view, s.n)), m.mirror * pkSchlick(m.f0, dot(s.n, s.view)));
}
#endif
#ifdef PK_CAMERA
// The reflection under a perspective camera (Phase 4 Task 28 part C, driver's ruling 1; spec "Detail sized to the
// screen": the slope spread "widens the highlight and blurs the reflection"). The slopes the footprint did not draw
// (pkSlopeSpread, glsl/footprint.ts; per sheet axis, set by materials.water) tilt the pixel's facets about its resolved
// normal. Along the view they move both what each facet mirrors and its Fresnel cosine, so the two are averaged together
// over the spread, as the blind water page averages its reflected sky (blind-water/notes.md "Reflected sky": taps of the
// slope spread along the view). The slope along the view's heading vd on the plane has variance
// sz^2 = v.x vd.x^2 + v.y vd.y^2 (the spread's axes, as the blind page reads it); each tap tilts the resolved slope by
// sz times a node of a unit Gaussian, and reads its own normal, its own mirror ray and its own Schlick reflectance, so
// Fresnel is averaged over the same slopes as the surround (the ruling's "averages Fresnel over the slope distribution").
// The taps (builder, stated): 16 at equal weight, the midpoints of 16 equal-probability strata of a Gaussian,
// Phi^-1((j + 0.5) / 16), scaled by 1.0405 so their variance is exactly 1 (the spread's variance is kept, as the
// highlight's spread keeps it). Why not the blind page's four Gauss-Hermite taps: at a grazing view what a facet mirrors
// is a narrow peak, a bright low sky at a high Fresnel just above the slope where its ray falls below the horizon, and
// four nodes step over it. Measured on test/pages/footprint with only the sky's mirror on (seed 1, the continuation's
// report): the far mean read 2.6% (light) and 4.0% (dark) under its 4x reference with the four taps; with stratum taps
// the page's own value moved by +0.14% at 8, +0.03% at 16 and 0 at 32 against 64, so 16 is the least count within 0.1%
// of 64 (the count was chosen by that convergence on the page's own value, not by the reference). Two departures from
// the blind page, stated: it lifts the mirror ray by 2 x the slope and raises Fresnel's cosine by 0.8 sqrt(v.x + v.y), a
// fit; here every tap tilts the normal itself. And a tap whose ray falls below the horizon reads the surround's 0 there
// (pkSurroundAt), not the blind page's low sky: the 4x reference frame the footprint law reads draws those slopes and
// meets the same 0. The slope across the view tilts the ray sideways and moves its elevation and the cosine only to
// second order, so the taps read along the view alone. With no spread (every other material, every wave drawn, or the
// fault 'footprint-dropped') the reflection is the single ray, as under the ortho camera.
const float PK_SPREAD_TAPS[16] = float[16](-1.93816, -1.37138, -1.05089, -0.80786, -0.60258, -0.41854, -0.24681, -0.08159, 0.08159, 0.24681, 0.41854, 0.60258, 0.80786, 1.05089, 1.37138, 1.93816);
vec3 pkSurroundSpread(Surf s, MatOut m) {
  vec2 v = pkSlopeSpread;
#ifdef PK_FAULT_SEA_FRESNEL_FLAT
  // The test fault 'sea-fresnel-flat' (Task 2d): Schlick's reflectance from the plane's normal, not the facet's, with and without spread.
  if (v.x + v.y <= 0.0) return pkSchlick(m.f0, s.view.z) * pkSurroundAt(pkSurroundP(s), reflect(-s.view, s.n));
#endif
  if (v.x + v.y <= 0.0) return pkSchlick(m.f0, dot(s.n, s.view)) * pkSurroundAt(pkSurroundP(s), reflect(-s.view, s.n));
  vec2 vd = s.view.xy / max(length(s.view.xy), 1e-6);
  float sz = sqrt(max(dot(v, vd * vd), 0.0));
  vec2 b = s.n.xy / max(s.n.z, 1e-4); // not-colour: the resolved normal's tilt, -grad h
  vec3 sum = vec3(0.0); // not-colour: empty sum
  for (int j = 0; j < 16; j++) {
    vec3 nj = normalize(vec3(b + PK_SPREAD_TAPS[j] * sz * vd, 1.0)); // not-colour: a tap's facet normal
#ifdef PK_FAULT_SEA_FRESNEL_FLAT
    sum += pkSchlick(m.f0, s.view.z) * pkSurroundAt(pkSurroundP(s), reflect(-s.view, nj));
    continue;
#endif
    sum += pkSchlick(m.f0, dot(nj, s.view)) * pkSurroundAt(pkSurroundP(s), reflect(-s.view, nj));
  }
  return sum / 16.0;
}
#endif
LightSum light_$(Surf s, MatOut m) {
  LightSum r;
${diffuse}#if defined(PK_FAULT_FILL_SHADOWED) && defined(PK_SHADOW)
  // The test fault 'fill-shadowed': the key's shadow takes the surround's fill too (the casting light's visibility, set
  // when the shade pass sums it; the fault needs the caster listed before the surround, as test/faults/fill-shadowed does).
  r.diffuse *= pkCastVis;
#endif
#if defined(PK_FAULT_FILL_GOBO_SHADOWED) && defined(PK_GOBO)
  // The test fault 'fill-gobo-shadowed': the key's gobo takes the surround's fill too (what the gobo passes, set when the
  // key sums its light; the fault needs the key listed before the surround, as test/faults/fill-gobo-shadowed does).
  r.diffuse *= pkGoboVis;
#endif
  // The reflection: the surround in the mirror direction from the pixel's sheet point, by Schlick's curve from the turned
  // normal and the view. Zero where the material's mirror share is 0 (every material until it sets one).
#if defined(PK_FAULT_FRESNEL_CONSTANT)
  // The test fault 'fresnel-constant': the reflection's share is fixed at 0.5, whatever the angle (the mirror law's (a)).
  r.spec = u_$_mirror * m.mirror * 0.5 * pkSurroundAt(pkSurroundP(s), reflect(-s.view, s.n));
#elif defined(PK_FAULT_FRESNEL_EXPONENT)
  // The test fault 'fresnel-exponent': Schlick's curve with exponent 3, not 5 (the mirror law's (a)).
  float k3 = 1.0 - clamp(dot(s.n, s.view), 0.0, 1.0);
  r.spec = u_$_mirror * m.mirror * (m.f0 + (1.0 - m.f0) * k3 * k3 * k3) * pkSurroundAt(pkSurroundP(s), reflect(-s.view, s.n));
#else
#ifdef PK_SURROUND_BLUR
  // A material that blurs (m.blur > 0: header) mixes the sharp reflection toward the blurred one by its share. Every
  // other pixel takes the sharp reflection below, unchanged.
  if (m.blur > 0.0) {
    vec3 sharp = vec3(0.0); // not-colour: the sharp read, left out where the blur takes the whole share
    if (m.blur < 1.0) {
#ifdef PK_CAMERA
      sharp = pkSurroundSpread(s, m);
#else
      sharp = pkSchlick(m.f0, dot(s.n, s.view)) * pkSurroundAt(pkSurroundP(s), reflect(-s.view, s.n));
#endif
    }
    r.spec = u_$_mirror * m.mirror * mix(sharp, pkSurroundBlur(s, m), m.blur);
  } else {
#endif
#ifdef PK_CAMERA
  r.spec = u_$_mirror * m.mirror * pkSurroundSpread(s, m);
#else
  r.spec = u_$_mirror * m.mirror * pkSchlick(m.f0, dot(s.n, s.view)) * pkSurroundAt(pkSurroundP(s), reflect(-s.view, s.n));
#endif
#ifdef PK_SURROUND_BLUR
  }
#endif
#endif
#ifdef PK_GRATING
  // Foil (ruling 3): the plain share (1 - diffract) mirrors, as above, and so does the grooves' zeroth order (part C,
  // ruling 5: diffract x FOIL_ZERO_ORDER, materials/foil.ts); the grating share takes the surround's brightest
  // direction as a light (pkSurroundBright: its light carries the surround's level, so level 0 switches it off), by the
  // grating's own colours. It is not scaled by the surround's mirror prop: the reflection-alone difference cancels it,
  // and it stays the iridescence law's to read. Under the ortho camera the direction is seen from the sheet's centre.
  if (m.diffract > 0.0) {
    vec3 bd; // not-colour: the brightest direction
    vec3 bl = pkSurroundBright(bd);
    r.spec = (1.0 - m.diffract + m.diffract * ${FOIL_ZERO_ORDER.toFixed(6)}) * r.spec + m.diffract * bl * gratingSpec(m, s.n, bd, s.view, 1.0);
  }
#endif
  return r;
}
`;

/**
 * What a surround gives the shade pass, each member the body of one GLSL function (or a block) in the file's own names
 * (`u_$_...`). Every member is required, so a surround that leaves one out does not compile in TypeScript: the shade
 * pass, the haze, foil and the planted faults call all of them, each on some pages only.
 */
export type SurroundGlsl = {
  /** Its uniforms, constants and helper functions. `u_$_fill` and `u_$_mirror` (the two terms' shares) must be among them. */
  decls: string;
  /** `vec3 pkSurround(vec3 dir)`: the radiance from the sheet's centre along a direction. */
  radiance: string;
  /** `vec3 pkSurroundAt(vec3 p, vec3 dir)`: the radiance from the sheet point p. `return pkSurround(dir);` for one at infinity. */
  radianceAt: string;
  /** `vec3 pkSurroundBlurAt(vec3 p, vec3 r0, vec3 g1, vec3 g2)`: the mean over a blurred ray (header). It may call `pkBlurUp`, `pkBlurGradient` and `pkPhi`. */
  blurAt: string;
  /** `vec3 pkSurroundFill(vec3 n)`: the radiance gathered over the half of it a face sees. */
  fill: string;
  /** `vec3 pkSurroundBright(out vec3 dir)`: its brightest direction and the light from there (foil's grating). */
  bright: string;
  /** The lines of the light function that set `r.diffuse`: SURROUND_DIFFUSE, or that with the surround's own faults. */
  diffuse: string;
  /** The test fault 'fill-painted': the block that defines `vec3 pkFillPainted(vec3 col, vec3 light)`, or null for a surround the fault does not change. */
  fillPainted: string | null;
};

/** The one place a surround's GLSL is put together: its own functions, then the shared terms. */
export const surroundGlsl = (g: SurroundGlsl): string => /* glsl */ `
${g.decls}
vec3 pkSurround(vec3 dir) {
${g.radiance}
}
vec3 pkSurroundAt(vec3 p, vec3 dir) {
${g.radianceAt}
}
#ifdef PK_SURROUND_BLUR
${BLUR_GAUSS}vec3 pkSurroundBlurAt(vec3 p, vec3 r0, vec3 g1, vec3 g2) { // not-colour: a point and directions
${g.blurAt}
}
#endif
${SURROUND_SEEN}
vec3 pkSurroundFill(vec3 n) {
${g.fill}
}
#ifdef PK_GRATING
vec3 pkSurroundBright(out vec3 dir) {
${g.bright}
}
#endif
#ifdef PK_FAULT_FILL_PAINTED
${g.fillPainted ?? "vec3 pkFillPainted(vec3 col, vec3 light) { return col; }"}
#endif
${surroundTerms(g.diffuse)}`;
