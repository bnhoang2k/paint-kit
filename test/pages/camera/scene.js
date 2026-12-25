// The camera test page's scene (Phase 4 Task 22), written once: test/pages/camera/index.html's paint call (and so its
// fault copies, test/faults/camera-*/index.html) and test/pages/host/scenes.js `camera` both build it here, so the host
// frame and the standalone frame draw one scene (test/pages/host/camera.test.ts row (e)), and the rows read its sizes
// from here (test/pages/camera/camera.test.ts, test/pages/host/camera.test.ts). Every value's reason is in notes.md.
// It takes the kit's builders as an argument and imports nothing, so a test file can read its numbers. Types: scene.d.ts.

/**
 * The card: 1.1 x 0.64 short-side units with 0.03 corners, centred, raised 0.02 with a rim that falls over its outer
 * 0.01 (shadow.html's card, larger). The strip: slot 1 where |y| < 0.035 and |x| < 0.48.
 */
export const CARD = { half: [0.55, 0.32], corner: 0.03, lift: 0.02, bevel: 0.01, strip: [0.48, 0.035] };
/** The key, from behind the card. */
export const KEY = { dir: [0, 1, 0.6], level: 0.9, kelvin: 4500 };
/** The strip's polished sheen. */
export const SHEEN = { tone: 0.5, roughness: 0.05, anisotropy: 0.1 };
/**
 * The mild camera of Task 23's first round (24 degrees off straight down): test/unit/law-camera.test.ts's round trips
 * read it. The law pages under a camera moved to STEEP (round 2), where a mild view could not tell a law that maps
 * through the camera from one that ignores it.
 */
export const MILD = { kind: "perspective", eye: [0, -0.5, 1.1], target: [0, 0, 0], up: [0, 0, 1], fovY: 40 };
/**
 * The steep camera every law page under a camera shares (Task 23 round 2: test/pages/camera-lamp, camera-shadow,
 * camera-off, camera-mirror, camera-tint; builder, from a geometric criterion stated before any reading,
 * test/pages/camera-lamp/notes.md): down the frame's middle column the view angle from the sheet's normal runs from 20
 * degrees at the near (bottom) row to 60 at the far (top) row, those rows meeting the sheet at y -0.45 and 0.45.
 */
export const STEEP = { kind: "perspective", eye: [0, -0.68944, 0.65786], target: [0, -0.13743, 0], up: [0, 0, 1], fovY: 40 };
/** The page's perspective camera: above the card's near edge, looking down its length. */
export const PERSPECTIVE = { kind: "perspective", eye: [0, -1, 0.6], target: [0, 0, 0], up: [0, 0, 1], fovY: 50 };

/**
 * The paint call, with no camera: the card (or, with `plane`, a flat sheet covering the whole sheet whose shade chunk
 * only defines PK_FIELD_UNBOUNDED, so under a perspective camera its coverage runs to the horizon), paper and the strip's
 * sheen, the key (with `key`'s extra options) and ambient. `kit`: the paint-kit module's `fields`, `materials`, `lights`
 * and `fromPage`.
 */
export function cameraScene({ fields, materials, lights, fromPage }, { plane = false, key = {} } = {}) {
  const card = fields.shape({
    writes: ["height", "coverage", "slot"],
    uniforms: { uHalf: CARD.half, uCorner: CARD.corner, uLift: CARD.lift, uBevel: CARD.bevel, uStrip: CARD.strip },
    glsl: /* glsl */ `
uniform vec2 uHalf, uStrip;
uniform float uCorner, uLift, uBevel;
float boxSd(vec2 p, vec2 b, float r) { vec2 d = abs(p) - b + r; return length(max(d, 0.0)) + min(max(d.x, d.y), 0.0) - r; }
vec4 field(vec2 uv, vec2 q) {
  float d = boxSd(q, uHalf, uCorner);
  if (d > 0.0) return vec4(0.0, 0.0, 0.0, 0.0);
  float rim = smoothstep(-uBevel, 0.0, d);
  float slot = all(lessThan(abs(q), uStrip)) ? 1.0 : 0.0;
  return vec4(uLift * (1.0 - rim * rim), 1.0, 0.0, slot);
}
`,
  });
  // The plane: the whole sheet covered and flat. Its shade chunk only defines PK_FIELD_UNBOUNDED (shade.ts), so under a
  // perspective camera its coverage (1 at the sheet's edges, read clamped beyond them) runs to the horizon.
  const flat = fields.shape({ writes: ["height", "coverage", "slot"], uniforms: {}, glsl: "vec4 field(vec2 uv, vec2 q) { return vec4(0.0, 1.0, 0.0, 0.0); }\n" });
  return {
    seed: 1,
    palette: fromPage({ ground: "--ground", ink: "--ink", accents: ["--accent"] }),
    fields: [plane ? { ...flat, shade: { glsl: "#define PK_FIELD_UNBOUNDED\n", uniforms: {} } } : card],
    materials: [materials.paper({ tone: 0.5 }), materials.sheen(SHEEN)],
    lights: [lights.key({ ...KEY, ...key }), lights.ambient(0.2)],
  };
}
