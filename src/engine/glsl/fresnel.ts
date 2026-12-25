// Fresnel reflectance, shared by every part that reflects: the thin film's two interfaces (glsl/film.ts) today, and the
// surround's mirror of the sky on water and gloss (Phase 4). Schlick's approximation of the Fresnel equations: the
// reflectance at cosine c between the ray and the normal is f0 + (1 - f0) (1 - c)^5, where f0 is the head-on reflectance.
// For an interface from air into index n, f0 = ((n - 1) / (n + 1))^2: 0.0201 for water at 1.33.
//
// Sources: C. Schlick, "An Inexpensive BRDF Model for Physically-based Rendering", Computer Graphics Forum 13(3), 1994;
// Wikipedia, "Schlick's approximation" (the formula and f0 from the two indices).
//
// The GLSL and the TypeScript compute the same thing; the TypeScript is the unit tests' and the checks' twin.

/**
 * `float pkSchlick(float f0, float c)`: Schlick's reflectance at cosine `c` (clamped to 0..1) for head-on reflectance
 * `f0`. `float pkF0(float ior)`: the head-on reflectance of an interface from air into index `ior`. The shade pass
 * stitches this chunk in on every page, after `GLSL_SURF`, so a material or a light may call either.
 */
export const GLSL_FRESNEL = /* glsl */ `
float pkSchlick(float f0, float c) {
  float k = 1.0 - clamp(c, 0.0, 1.0);
  float k2 = k * k;
  return f0 + (1.0 - f0) * k2 * k2 * k;
}
float pkF0(float ior) { float r = (ior - 1.0) / (ior + 1.0); return r * r; }
`;

/** Schlick's reflectance at cosine `c` (clamped to 0..1) for head-on reflectance `f0`: the twin of GLSL `pkSchlick`. */
export function schlick(f0: number, c: number): number {
  const k = 1 - Math.min(1, Math.max(0, c));
  const k2 = k * k;
  return f0 + (1 - f0) * k2 * k2 * k;
}

/** The head-on reflectance of an interface from air into index `ior`, ((ior - 1) / (ior + 1))^2: the twin of GLSL `pkF0`. */
export function f0OfIor(ior: number): number {
  const r = (ior - 1) / (ior + 1);
  return r * r;
}
