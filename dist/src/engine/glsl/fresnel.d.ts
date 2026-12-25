/**
 * `float pkSchlick(float f0, float c)`: Schlick's reflectance at cosine `c` (clamped to 0..1) for head-on reflectance
 * `f0`. `float pkF0(float ior)`: the head-on reflectance of an interface from air into index `ior`. The shade pass
 * stitches this chunk in on every page, after `GLSL_SURF`, so a material or a light may call either.
 */
export declare const GLSL_FRESNEL = "\nfloat pkSchlick(float f0, float c) {\n  float k = 1.0 - clamp(c, 0.0, 1.0);\n  float k2 = k * k;\n  return f0 + (1.0 - f0) * k2 * k2 * k;\n}\nfloat pkF0(float ior) { float r = (ior - 1.0) / (ior + 1.0); return r * r; }\n";
/** Schlick's reflectance at cosine `c` (clamped to 0..1) for head-on reflectance `f0`: the twin of GLSL `pkSchlick`. */
export declare function schlick(f0: number, c: number): number;
/** The head-on reflectance of an interface from air into index `ior`, ((ior - 1) / (ior + 1))^2: the twin of GLSL `pkF0`. */
export declare function f0OfIor(ior: number): number;
