import type { Vec3 } from "../palette.ts";
/**
 * The lowest l.z (the sine of the light's elevation) the gobo projects at: 0.02, about 1.1 degrees. Under it the plane
 * offset would run off toward infinity; the GLSL and `goboOffset` both clamp to it. Builder: a key that low lights a flat
 * sheet with under 2% of its level, so nothing a page shows rests on it.
 */
export declare const GOBO_MIN_Z = 0.02;
/** The gobo's patterns, by the uniform `goboPattern` each one is drawn with. */
export declare const GOBO_PATTERNS: {
    readonly window: 0;
    readonly leaves: 1;
};
/**
 * The window pattern (`GOBO_PATTERNS.window`): a window of `panes` (cols x rows, default `GOBO_WINDOW.panes`, 3 x 3)
 * panes, each `scale` short-side units wide and `aspect x scale` tall (default `GOBO_WINDOW.aspect`, 1), its mullions `GOBO_WINDOW.bar` x `scale` wide on
 * both axes (in the plane's own units, so a tall pane keeps thin bars), its outer frame `frame` x `scale` wide (default
 * `GOBO_WINDOW.bar`), centred on the window's outer edge as a mullion is centred on a pane's edge; lit in the panes, dark
 * on the bars and all round the window (the wall). `tilt` turns the window in its own plane about its centre. Builder:
 * three panes a side read as a window, not as a grid, and keep the pattern finite (one peak in its cross-correlation).
 * `jitter`: the seed moves the window by up to that share of `scale` each way in the plane.
 */
export declare const GOBO_WINDOW: {
    readonly panes: readonly [3, 3];
    readonly aspect: 1;
    readonly bar: 0.12;
    readonly jitter: 0.5;
};
/**
 * The leaves pattern (`GOBO_PATTERNS.leaves`): light through a canopy, `fbm` (4 octaves) of the plane position over
 * `scale`, lit where it rises over `cut`. `slope` is the noise's typical rate of change per unit of `p / scale`, so a
 * penumbra of w short-side units spans `w x slope / scale` of the noise's value (the smoothstep's width). `sway`: the
 * pattern drifts by `sway x amp x scale` in the plane on two slow sines (periods 2 pi / `rate`, about 7.0 s and 10.0 s),
 * their phases from the seed. Builder, every value: a cut of 0.1 lights the sheet in breaks a leaf or two across (about half of it, by eye on the sheet); a
 * drift of a quarter of a leaf at sway 1, over seconds, reads as a breeze and stays far under the flash check's rate.
 */
export declare const GOBO_LEAVES: {
    readonly octaves: 4;
    readonly cut: 0.1;
    readonly slope: 1.5;
    readonly amp: 0.25;
    readonly rate: readonly [0.9, 0.63];
};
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
export declare const GLSL_GOBO: string;
/**
 * The plane offset `height x l.xy / max(l.z, GOBO_MIN_Z)` for a light along `dir` (any length; it is made unit first),
 * in short-side units, x right, y up: where on the gobo's plane the ray from a sheet point toward the light crosses it,
 * relative to that point. The twin of the offset in GLSL `pkGobo`.
 */
export declare function goboOffset(height: number, dir: Vec3 | readonly number[]): [number, number];
/**
 * The gobo law's oracle: how far the pattern on the sheet slides when its light turns from `dirA` to `dirB`, in
 * short-side units, x right, y up (the sheet's frame; a frame's rows run down, so a law flips y to read pixels). A sheet
 * point reads the plane at its own position plus the offset, so the pattern lands where the offset is taken back: it
 * slides by minus the offset's change, away from the light's move. The slide's length is `height` times the change of
 * `l.xy / l.z`, so the same turn about the view axis throws it farther under a lower light (1 / tan(elevation)).
 */
export declare function goboShift(height: number, dirA: Vec3 | readonly number[], dirB: Vec3 | readonly number[]): [number, number];
