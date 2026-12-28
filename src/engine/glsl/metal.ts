// The dim body under a clear or metal coat, from the page's own ink and the slot's tone, which the foil, the film, the
// sheen and the glass share. Each chunk is lines of a material's surface function: `$` is the material's own name in it.

/** `inkDark`: whether the ink is darker than the tone. */
export const INK_DARK = /* glsl */ `  bool inkDark = dot(uInk, vec3(0.2126, 0.7152, 0.0722)) < dot(u_$_tone, vec3(0.2126, 0.7152, 0.0722)); // not-colour: Rec. 709 luminance weights`;

/** `m.albedo`: 0.6 of the darker of the two, a little toward the lighter. Needs mixOklab. */
export const METAL_BODY = /* glsl */ `${INK_DARK}
  m.albedo = 0.6 * mixOklab(inkDark ? uInk : u_$_tone, inkDark ? u_$_tone : uInk, 0.3);`;
