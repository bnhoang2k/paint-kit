// The gobo (Phase 4 Task 8): a mask on a plane at a declared height above the sheet, in front of a directional light, that
// throws a patterned shadow (window bars or leaves). `lights.key`'s `gobo` option (lights/basic.ts `GoboOptions`).
//
// The geometry: a point q on the sheet sees the light along l (unit, toward the light); that ray crosses the gobo's
// plane, `height` short-side units up, at q + height x l.xy / l.z. The pattern is read there. So when the light moves,
// the pattern on the sheet slides against the plane offset's change (`goboShift`), the right way for a shadow, and the
// slide per unit of turn grows as 1 / l.z: under a low light the same turn throws the pattern much farther (the
// pattern's offset from the light's foot, height / tan(elevation), stretches). The pattern's edge softens with its
// height: its penumbra is `soft x height` short-side units wide.
//
// The GLSL and the TypeScript compute the same plane offset; the TypeScript is the gobo law's oracle (part of
// src/checks/laws/gobo.ts) and the unit tests' twin.

import type { Vec3 } from "../palette.ts";

/**
 * The lowest l.z (the sine of the light's elevation) the gobo projects at: 0.02, about 1.1 degrees. Under it the plane
 * offset would run off toward infinity; the GLSL and `goboOffset` both clamp to it. Builder: a key that low lights a flat
 * sheet with under 2% of its level, so nothing a page shows rests on it.
 */
export const GOBO_MIN_Z = 0.02;

/** The gobo's patterns, by the uniform `goboPattern` each one is drawn with. */
export const GOBO_PATTERNS = { window: 0, leaves: 1 } as const;

/**
 * The window pattern (`GOBO_PATTERNS.window`): a window of `panes` (cols x rows, default `GOBO_WINDOW.panes`, 3 x 3)
 * panes, each `scale` short-side units wide and `aspect x scale` tall (default `GOBO_WINDOW.aspect`, 1), its mullions `GOBO_WINDOW.bar` x `scale` wide on
 * both axes (in the plane's own units, so a tall pane keeps thin bars), its outer frame `frame` x `scale` wide (default
 * `GOBO_WINDOW.bar`), centred on the window's outer edge as a mullion is centred on a pane's edge; lit in the panes, dark
 * on the bars and all round the window (the wall). `tilt` turns the window in its own plane about its centre. Builder:
 * three panes a side read as a window, not as a grid, and keep the pattern finite (one peak in its cross-correlation).
 * `jitter`: the seed moves the window by up to that share of `scale` each way in the plane.
 */
export const GOBO_WINDOW = { panes: [3, 3], aspect: 1, bar: 0.12, jitter: 0.5 } as const;

/**
 * The leaves pattern (`GOBO_PATTERNS.leaves`): light through a canopy, `fbm` (4 octaves) of the plane position over
 * `scale`, lit where it rises over `cut`. `slope` is the noise's typical rate of change per unit of `p / scale`, so a
 * penumbra of w short-side units spans `w x slope / scale` of the noise's value (the smoothstep's width). `sway`: the
 * pattern drifts by `sway x amp x scale` in the plane on two slow sines (periods 2 pi / `rate`, about 7.0 s and 10.0 s),
 * their phases from the seed. Builder, every value: a cut of 0.1 lights the sheet in breaks a leaf or two across (about half of it, by eye on the sheet); a
 * drift of a quarter of a leaf at sway 1, over seconds, reads as a breeze and stays far under the flash check's rate.
 */
export const GOBO_LEAVES = { octaves: 4, cut: 0.1, slope: 1.5, amp: 0.25, rate: [0.9, 0.63] } as const;

/**
 * GLSL for a page whose key has a gobo (`PK_GOBO`: `Light.gobo`). `float pkGobo(vec2 q, vec3 l, float pattern, float
 * height, float scale, float soft, float sway, vec2 origin, vec2 panes, float aspect, vec2 tilt, float frame)`: the
 * share of the light that passes the gobo at sheet point `q` (short-side units, centred, x right, y up) for a light
 * along unit `l`. The pattern is read at the plane point `q + height x l.xy / max(l.z, GOBO_MIN_Z)` less `origin`, the plane point the page's declared direction throws onto
 * the sheet's centre (so a window lands centred under the light as the page declares it, and slides from there).
 * `pattern`: 0 window, 1 leaves. `soft`: penumbra per unit of height. `sway`: the leaves' drift, 0 still. The window's
 * own: `panes` (cols, rows), `aspect` (pane height over width), `tilt` (cos, sin of its turn in its plane) and `frame`
 * (the outer frame's width over `scale`); the leaves read none of them. The window's plane point, less the seed's
 * jitter, is turned by -tilt about the window's centre before the panes are read, so the turn moves the pattern only:
 * the plane offset is added before it in the sheet's frame, and the slide (`goboShift`) is the same at any tilt.
 * Seeded from `uSeed`; `sway` moves with `uTime`. The shade pass stitches it in after the finish's uniforms, only on a page with a
 * gobo. The key multiplies its own diffuse and highlight by it inside its `light_$`; nothing else reads it (the bounce
 * lives in its own `bounce_$`, the sky in its own light).
 * Test fault `gobo-fixed` (paint.ts): the pattern is read at `q` itself, so it does not move with the light. Test fault
 * `gobo-tilt-slide`: the plane offset (less `origin`) is added after the turn, in the window's turned frame, so on the
 * sheet it turns with the tilt and the slide with it (by the tilt's angle off `goboShift`). Test fault
 * `fill-gobo-shadowed`: the key records what its gobo passes in `pkGoboVis`, and the sky multiplies its fill by it.
 */
export const GLSL_GOBO = /* glsl */ `
#ifdef PK_GOBO
#ifdef PK_FAULT_FILL_GOBO_SHADOWED
// The test fault 'fill-gobo-shadowed': the share the key's gobo passes at this point, which the sky then multiplies into its fill.
float pkGoboVis = 1.0;
#endif
const float GOBO_MIN_Z = ${GOBO_MIN_Z.toFixed(4)};
// One axis of the window: 1 in a pane, 0 on a bar or outside the frame, over a penumbra w. c, w, the pane's size cell
// and the frame's width are in units of the gobo's scale (one pane's width); n panes on the axis. An odd n centres a
// pane on the window's centre, an even n a mullion.
float pkGoboAxis(float c, float w, float n, float cell, float frame) {
  float off = 0.5 - 0.5 * mod(n, 2.0);
  float d = min(cell * abs(fract(c / cell + off) - 0.5) - ${(GOBO_WINDOW.bar / 2).toFixed(4)}, (0.5 * n * cell - abs(c)) - 0.5 * frame);
  return clamp(0.5 + d / max(w, 1e-4), 0.0, 1.0);
}
float pkGobo(vec2 q, vec3 l, float pattern, float height, float scale, float soft, float sway, vec2 origin, vec2 panes, float aspect, vec2 tilt, float frame) {
#ifdef PK_FAULT_GOBO_FIXED
  vec2 p = q;
#else
  vec2 p = q + height * l.xy / max(l.z, GOBO_MIN_Z) - origin;
#endif
  float w = soft * height;
  if (pattern < 0.5) {
    vec2 jit = (hash22(vec2(uSeed * 0.37, 1.3)) - 0.5) * 2.0 * ${GOBO_WINDOW.jitter.toFixed(2)} * scale;
#ifdef PK_FAULT_GOBO_TILT_SLIDE
    vec2 v = q - jit;
#else
    vec2 v = p - jit;
#endif
    // Turned by -tilt about the window's centre (the plane point less the jitter): the pattern turns about its centre,
    // and a change of the plane offset still slides it on the sheet by minus that change, whatever the tilt.
    v = vec2(tilt.x * v.x + tilt.y * v.y, tilt.x * v.y - tilt.y * v.x);
#ifdef PK_FAULT_GOBO_TILT_SLIDE
    v += height * l.xy / max(l.z, GOBO_MIN_Z) - origin;
#endif
    vec2 c = v / scale;
    return pkGoboAxis(c.x, w / scale, panes.x, 1.0, frame) * pkGoboAxis(c.y, w / scale, panes.y, aspect, frame);
  }
  vec2 drift = sway * ${GOBO_LEAVES.amp.toFixed(2)} * scale * vec2(sin(uTime * ${GOBO_LEAVES.rate[0].toFixed(2)} + 6.2832 * hash11(uSeed * 0.71 + 0.3)), sin(uTime * ${GOBO_LEAVES.rate[1].toFixed(2)} + 6.2832 * hash11(uSeed * 0.53 + 0.9)));
  float v = fbm((p + drift) / scale + uSeed * vec2(0.31, 0.17), ${GOBO_LEAVES.octaves});
  float k = 0.02 + 0.5 * w * ${GOBO_LEAVES.slope.toFixed(2)} / scale;
  return smoothstep(${GOBO_LEAVES.cut.toFixed(2)} - k, ${GOBO_LEAVES.cut.toFixed(2)} + k, v);
}
#endif
`;

/**
 * The plane offset `height x l.xy / max(l.z, GOBO_MIN_Z)` for a light along `dir` (any length; it is made unit first),
 * in short-side units, x right, y up: where on the gobo's plane the ray from a sheet point toward the light crosses it,
 * relative to that point. The twin of the offset in GLSL `pkGobo`.
 */
export function goboOffset(height: number, dir: Vec3 | readonly number[]): [number, number] {
  const n = Math.hypot(dir[0]!, dir[1]!, dir[2]!);
  if (!(n > 0)) throw new RangeError("paint-kit: goboOffset needs a direction of non-zero length");
  const z = Math.max(dir[2]! / n, GOBO_MIN_Z);
  return [(height * dir[0]!) / n / z, (height * dir[1]!) / n / z];
}

/**
 * The gobo law's oracle: how far the pattern on the sheet slides when its light turns from `dirA` to `dirB`, in
 * short-side units, x right, y up (the sheet's frame; a frame's rows run down, so a law flips y to read pixels). A sheet
 * point reads the plane at its own position plus the offset, so the pattern lands where the offset is taken back: it
 * slides by minus the offset's change, away from the light's move. The slide's length is `height` times the change of
 * `l.xy / l.z`, so the same turn about the view axis throws it farther under a lower light (1 / tan(elevation)).
 */
export function goboShift(height: number, dirA: Vec3 | readonly number[], dirB: Vec3 | readonly number[]): [number, number] {
  const a = goboOffset(height, dirA);
  const b = goboOffset(height, dirB);
  return [-(b[0] - a[0]), -(b[1] - a[1])];
}
