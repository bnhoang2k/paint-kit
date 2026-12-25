// Opt-in slope moments under a perspective camera (Phase 4 Task 28 part D2; the owner's threeway handoff HO-1, from the
// experiment EXP-001's variant C). Stitched into the shade source only when shadeSource's camera is perspective, the
// sheet is float and some material opts in (`Material.moments`; derive.ts `momentsOn`): every other page, paper and
// denim included, compiles none of it, so its text is the part D1 text.
//
// The mips (derive.ts) average the height, so a far footprint's normal is the mean surface's: the slopes it averages
// away no longer reach the highlight, and a rough surface reads as a smooth one. derive.ts stores the slope moments
// E[sx], E[sy], E[sx^2 + sy^2] at level 0 and mips them linearly; here:
// - `float pkSlopeVar(vec2 uv)`: the footprint's slope variance, sigma^2 = max(E[s.s] - |E[s]|^2, 0), read through the
//   one footprint helper (glsl/sample.ts pkSheetRead). Scalar: the sum of both axes' variances, with no cross moment.
//   At level 0 (a footprint inside one texel) the three values are one texel's and sigma^2 is 0 but for half-float
//   rounding; the clamp takes its negative half to 0.
// - `MatOut pkMomentsWiden(MatOut m, Surf s)`: what the material dispatch applies to an opted-in material's output.
//   The mip's slope variance adds to the lobe's own (the LEAN mapping, Olano and Baker 2010), with the lobe's
//   integral kept, so the far highlight spreads and dims but keeps its light:
//   - round lobe (aniso 0, specLobe's Blinn-Phong, exponent e = mix(8, 128, 1 - rough)): the water's slope-spread form
//     (materials/water.ts SPREAD_GLSL). e maps to Beckmann alpha^2 = 2 / (e + 2), alpha^2 grows by sigma^2,
//     e' = max(2 / alpha'^2 - 2, 8), spec scales by (e' + 2) / (e + 2), and rough is set back from e';
//   - Ward lobe (aniso above 0): exp(-(t / a)^2) per axis holds slope variance a^2 / 2; the isotropic sigma^2 adds
//     sigma^2 / 2 to each axis, so a'^2 = a^2 + sigma^2 on both. spec scales by (ax ay) / (ax' ay'), the lobe's integral
//     kept. specLobe's widths are ax = rough (1 + aniso) and ay = rough (1 - 0.9 aniso); rough' and aniso' are solved
//     from ax' and ay' so specLobe, unchanged, draws the widened lobe: rough' = (0.9 ax' + ay') / 1.9 and
//     aniso' = (ax' - ay') / (0.9 ax' + ay'), held above 0 so the lobe stays a Ward one.
//   rough and aniso are what the lights read, so the widening reaches every light's highlight (and foil's grating,
//   which reads rough as its line width), the way the water's spread does.

export const GLSL_MOMENTS = /* glsl */ `
uniform sampler2D uMoments;
float pkSlopeVar(vec2 uv) {
  vec4 mo = pkSheetRead(uMoments, uv);
  return max(mo.z - dot(mo.xy, mo.xy), 0.0);
}
MatOut pkMomentsWiden(MatOut m, Surf s) {
  float v = pkSlopeVar(s.uv);
  if (v <= 0.0) return m;
  if (m.aniso <= 0.0) {
    float e = mix(8.0, 128.0, 1.0 - m.rough);
    float e2 = max(2.0 / (2.0 / (e + 2.0) + v) - 2.0, 8.0);
    m.rough = 1.0 - (e2 - 8.0) / 120.0;
    m.spec *= (e2 + 2.0) / (e + 2.0);
    return m;
  }
  float ax = max(m.rough * (1.0 + m.aniso), 0.02);
  float ay = max(m.rough * (1.0 - 0.9 * m.aniso), 0.02);
  float ax2 = sqrt(ax * ax + v);
  float ay2 = sqrt(ay * ay + v);
  m.spec *= (ax * ay) / (ax2 * ay2);
  m.rough = (0.9 * ax2 + ay2) / 1.9;
  m.aniso = max((ax2 - ay2) / (0.9 * ax2 + ay2), 1e-4);
  return m;
}
`;
