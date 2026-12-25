// `picture`: a surface shaded from an exported picture set (the export pass's colour, normal and roughness pictures,
// Phase 5 Task 2) by the kit's own lights, in the reduced model three.js's standard material is stood in for by: diffuse plus
// the kit's specular lobe at F0 0.04 (standing in for three.js's GGX), no wrap, no anisotropy. The gate's export check (Phase 5 Task 6) relights a set with it and compares the
// result with the live swatch; a page shows a set the same way.
// The pictures load before the material exists: the kit's material contract holds decoded pictures only
// (`Material.textures`, as `fields.halftone` and `materials.water` take theirs), so this factory returns a Promise.
import type { Material } from "../types.ts";
import { INK_F0 } from "../shade.ts";
import { made } from "../kit.ts";

export type PictureOptions = {
  /** URL of the colour picture: sRGB-encoded, as the export writes it (decoded to linear here). */
  color: string;
  /** URL of the normal picture: tangent space, +X right, +Y up (three.js's normalMap), `n * 0.5 + 0.5`. */
  normal: string;
  /** URL of the roughness picture: roughness in the green channel, 0..1. */
  rough: string;
  /** Metres one repeat of the pictures spans (the export's sidecar value). Carried for the page; the picture repeats once over the sheet. */
  metres?: number;
};

/**
 * The highlight's scale, `MatOut.spec`: three.js's standard material's dielectric reflectance at normal incidence,
 * F0 = 0.04 (an interface from air into index 1.5, `INK_F0`), the one highlight it lights a non-metal with; the live swatch drawn reduced takes the same value (shade.ts REDUCED_RESET). Reused from
 * the ink's own F0 so the two never drift apart.
 */
export const PICTURE_SPEC = INK_F0;

/** Loads one picture to a decoded bitmap, or throws a named error with the URL. */
async function load(role: string, url: string): Promise<ImageBitmap> {
  let res: Response;
  try {
    res = await fetch(url);
  } catch (e) {
    throw new Error(`paint-kit: materials.picture could not load its ${role} picture ${url}: ${(e as Error).message}`);
  }
  if (!res.ok) throw new Error(`paint-kit: materials.picture could not load its ${role} picture ${url}: HTTP ${res.status}`);
  // No colour conversion, no premultiplying: the normal and roughness pictures are data, not colours. The bitmap is flipped
  // here because a bitmap upload ignores UNPACK_FLIP_Y_WEBGL (fields/halftone.ts): the picture's top row must land at uv y 1.
  try {
    return await createImageBitmap(await res.blob(), { colorSpaceConversion: "none", premultiplyAlpha: "none", imageOrientation: "flipY" });
  } catch (e) {
    throw new Error(`paint-kit: materials.picture could not decode its ${role} picture ${url}: ${(e as Error).message}`);
  }
}

/** The material, from three pictures. Resolves when all three have loaded and decoded. */
export async function picture(opts: PictureOptions): Promise<Material> {
  const [color, normal, rough] = await Promise.all([load("colour", opts.color), load("normal", opts.normal), load("roughness", opts.rough)]);
  // Marked here, on the resolved material: the kit's mark on a factory's return would sit on the Promise (kit.ts `made`).
  return made("materials.picture", (): Material => ({
    id: "picture",
    props: { ...opts },
    with: () => {
      throw new Error("paint-kit: materials.picture loads its pictures once; make a new one with materials.picture(options)");
    },
    laws: ["relief", "highlight"],
    uniforms: { spec: PICTURE_SPEC },
    textures: { color, normal, rough },
    glsl: /* glsl */ `
uniform sampler2D u_$_color, u_$_normal, u_$_rough;
uniform float u_$_spec;
// The sRGB transfer curve's inverse (the export's colour pictures are encoded with linearToSrgb, src/engine/export.ts).
vec3 $_decode(vec3 c) {
  return mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(vec3(0.04045), c)); // not-colour: sRGB constants
}
MatOut mat_$(Surf s) {
  // The upload clamps, so the repeat is made here; a picture that tiles shows no seam at the wrap.
  vec2 uv = fract(s.uv);
  MatOut m = matBase(s);
  m.albedo = $_decode(texture(u_$_color, uv).rgb);
  // Tangent space: +X right and +Y up on the sheet, +Z along the sheet's own normal (three.js's normalMap).
  vec3 nt = texture(u_$_normal, uv).xyz * 2.0 - 1.0; // not-colour: a tangent-space normal
  vec3 t = normalize(cross(vec3(0.0, 1.0, 0.0), s.n)); // not-colour: the sheet's +X tangent
  vec3 b = cross(s.n, t); // not-colour: the sheet's +Y tangent
  m.n = normalize(t * nt.x + b * nt.y + s.n * nt.z);
  m.rough = texture(u_$_rough, uv).g;
  m.wrap = 0.0;
  m.aniso = 0.0;
  m.spec = u_$_spec;
  // No ink is printed here: the exported colour picture already holds the swatch's own ink.
  return m;
}
`,
  }))();
}
