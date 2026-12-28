import { type Ramp, type Vec3 } from "../palette.ts";
import type { Light, Uniforms } from "../types.ts";
export declare const D65 = 6504;
/** The tint a key's colour takes toward the palette's ground by default (`KeyOptions.tint`); the studio's kelvin panels use it too. */
export declare const KEY_DEFAULT_TINT = 0.15;
/** `kelvin` light tinted by `tint` 0..1 toward the ground's hue and chroma, at the light's own lightness. */
export declare function paletteLight(kelvin: number, tint: number, ramp: Ramp): Vec3;
/** A light's `specular` prop as its uniform: 0..1, default 1. */
export declare const specularOf: (v: number | undefined) => number;
export declare function ambient(level: number): Light;
export type KeyOptions = {
    dir: Vec3;
    level: number;
    kelvin?: number;
    tint?: number;
    /**
     * 0..1, how much of its specular term (the highlight) the light gives; default 1. Pages leave it alone: the
     * relight check's highlight law switches it to 0 to read the highlight alone (frame on minus frame off).
     */
    specular?: number;
    /**
     * Tilt with the engine's eased pointer (pointer.ts): the light's direction is `dir` + follow x (pointer x - 0.5,
     * 0.5 - pointer y, 0), read per draw, its diffuse and its highlight alike. At the pointer's rest (the centre) it is
     * `dir`. Unset: the light keeps `dir`.
     */
    follow?: number;
    /**
     * The light casts a shadow from the sheet's height (Phase 2 Task 7): it falls on the side away from the light, moves
     * against it, and softens with height. `soft`: short-side units of penumbra per unit of the blocker's height above
     * the receiver (0 is a hard edge). `ground` (default false): the shadow also darkens the bare ground (coverage 0),
     * which otherwise stays unlit. Declares the shadow law. `null` or unset: no shadow (the relight check's shadow law
     * reads the frame with `setLight(i, { shadow: null })`).
     */
    shadow?: ShadowOptions | null;
    /**
     * The bounce (Phase 4 Task 7): the key's light after it leaves the ground below, lighting faces turned from the world's
     * up (`PaintOptions.up`). Its colour is the key's colour times the ground token's (`uGround`, ramp stop 0); its level
     * follows the key's level and how squarely the key hits the ground (`max(dot(l, up), 0)`); a face gets the share
     * `(1 - dot(n, up)) / 2` of it, so a face along up gets none and a face turned straight down all of it. The diffuse
     * sum gains `colour * uGround * level * max(dot(l, up), 0) * (1 - dot(n, up)) / 2` (GLSL `pkBounce`, shade.ts, called
     * from the key's `bounce_$`). `level` 0..1: the share of the key's light the ground returns. With the key at level 0
     * it adds nothing: it is the same light. Declares no law (a bar lists `bounce`: it needs a face turned from up). `null`
     * or unset: no bounce (the relight check's bounce law reads the frame with `setLight(i, { bounce: null })`).
     * Structural: changing it recompiles. It comes from the ground, not along the key, so the key's own shadow (and
     * anything else that masks the key's light on its way in) does not darken it.
     */
    bounce?: BounceOptions | null;
    /**
     * The gobo (Phase 4 Task 8): a patterned mask (window bars or leaves) on a plane `height` above the sheet, in front of
     * the key, projected along the key's direction (GLSL `pkGobo`, glsl/gobo.ts, called from the key's `gobo_$`). It
     * multiplies the key's own diffuse and highlight only: the sky's fill, the key's bounce and every other light still
     * reach the pattern's shadow. It slides against the key's move by `goboShift` and its edge softens with its height.
     * Placed so that under the declared `dir` the pattern's centre lands on the sheet's centre (with the seed's offset).
     * Declares the gobo law. `null` or unset: no gobo (the relief, highlight and shadow laws read the frame with
     * `setLight(i, { gobo: null })`). Structural: adding or removing it recompiles; its numbers (the window's `panes`,
     * `aspect`, `tilt` and `frame` among them) are uniforms.
     */
    gobo?: GoboOptions | null;
    /**
     * The key sits behind the sheet (Phase 4 Task 9; `Light.behind`): its light reaches the sheet's back and shows only
     * through a material that passes it (`materials.glass`, `materials.paper` with `transmit`), on the shade pass's back
     * path, never on the front. `dir` then points from the surface toward the light behind, so its z is below 0; the
     * light falls on the sheet's back by lambert on the back's normal (-n), and `level` is how much reaches a flat
     * sheet's back. It gives no highlight. It declares the transmit law in place of its own. A key behind takes no
     * `shadow`, `bounce` or `gobo` (a RangeError): each is a term on the front, which the back path never reads. Unset:
     * a key on the front, as before. Structural: changing it recompiles.
     */
    behind?: boolean;
};
/**
 * A light behind the sheet, checked: a RangeError when its direction (or bulb) is not behind, or when it carries a
 * front-only term. `z` is the key's `dir` z, or the lamp's `at` z; `front` names the front-only options it was given.
 */
export declare function behindOf(light: string, behind: boolean | undefined, z: number, zName: string, front: string[]): boolean;
/**
 * The lambert lines of a key or a lamp: `lit` on the surface point's normal, and `ref` the reference a flat sheet
 * gets, for direction `l` (toward the light) and the reference direction's z `refZ` (an expression). On the front it is
 * the normal `s.n` and the front's +z; behind the sheet, the back's normal -s.n and its -z.
 */
export declare const lambert: (behind: boolean, refZ: string, refLine: (z: string) => string) => string;
/** A light behind gives no highlight: the back path reads only its diffuse term. */
export declare const NO_SPEC = "  r.spec = vec3(0.0); // not-colour: a light behind gives no highlight\n";
/**
 * A key's gobo: see `KeyOptions.gobo`. `pattern`: "window" (panes with dark bars and wall) or "leaves" (light
 * through a canopy). `height`: the gobo's plane above the sheet, short-side units, over 0. `scale`: one pane's width,
 * or one leaf's size, short-side units, over 0. `soft`: penumbra per unit of height (0 is a hard edge). `sway`: the
 * pattern's drift in a breeze, seeded, as a share of `scale` x 0.25 (0 or unset: still).
 * The window's own (`pattern: "window"` only; set on leaves, each is a RangeError): `panes`, `[cols, rows]`, whole
 * numbers at or above 1 (default 3 x 3); `aspect`, one pane's height over its width, over 0 (default 1); `tilt`, the
 * window's turn in its own plane about its centre, degrees, counter-clockwise (default 0); `frame`, the outer frame's
 * width as a share of `scale`, at or above `GOBO_WINDOW.bar` (default 0.12, the mullions' width; it is centred on the
 * window's outer edge, so the dark border seen inside the window is `frame / 2` x `scale`). Mullions stay
 * `GOBO_WINDOW.bar` x `scale` wide on both axes. Each is a uniform: changing it does not recompile. The tilt turns the
 * pattern only, so the slide when the key moves (`goboShift`) is the same at any tilt.
 */
export type GoboOptions = {
    pattern: "window" | "leaves";
    height: number;
    scale: number;
    soft: number;
    sway?: number;
    panes?: [number, number];
    aspect?: number;
    tilt?: number;
    frame?: number;
};
/**
 * A gobo's uniforms, checked (a RangeError naming the field), or null when the key has no gobo. `goboOrigin` is the
 * plane offset of the declared direction `dir`, so the pattern's centre lands on the sheet's centre under it.
 * `goboPanes`, `goboAspect`, `goboTilt` (the tilt's cos and sin) and `goboFrame` are the window's; a leaves gobo
 * carries their defaults, which it never reads.
 */
export declare function goboOf(g: GoboOptions | null | undefined, dir: Vec3): Uniforms | null;
/** A key's bounce: see `KeyOptions.bounce`. */
export type BounceOptions = {
    level: number;
};
/** A bounce's level, checked: a number 0..1, else a RangeError naming it. Null when the key has no bounce. */
export declare function bounceOf(b: BounceOptions | null | undefined): number | null;
/** A light's shadow: see `KeyOptions.shadow`. */
export type ShadowOptions = {
    soft: number;
    ground?: boolean;
};
/** The structural shadow flag (`Light.shadow`) and the uniforms of a light's `shadow` option, or nothing without one. */
export declare function shadowOf(sh: ShadowOptions | null | undefined): {
    shadow?: {
        ground: boolean;
    };
    soft?: number;
};
/** Rotates `d` about the view axis (z) by `deg` degrees. */
export declare const swing: (d: Vec3, deg: number) => Vec3;
/**
 * A directional light. `dir` points from the surface toward the light (x right, y up, z toward the viewer).
 * `level` is how bright a flat sheet is under it: slopes facing the light get more, slopes facing away less.
 * Test positions: the declared `dir`, and that `dir` swung 60 degrees about the view axis (or the swing the sky law
 * asks for, to keep the sun's disc in the frame).
 */
export declare function key(opts: KeyOptions, declared?: KeyOptions): Light;
/**
 * What `lights.sun` (lights/sun.ts) adds to the key it builds on: its id and laws, the `with` that makes a sun again,
 * the extra uniforms (its disc and glow), and three GLSL parts: `head`, lines at the top of each function that lights
 * the sheet along the light's direction (`light_$`, `ray_$`, `bounce_$`; the sun's planted fault sun-sheet-fixed),
 * `gate`, lines in `light_$` before it returns (the sun below the horizon gives no light), and `tail`, text after the
 * key's (its `dome_$`). A key has none, so its source is the key's own.
 */
export type DirectionalExtra = {
    id: string;
    laws: Light["laws"];
    with: (p: Record<string, unknown>) => Light;
    uniforms: Uniforms;
    /** GLSL before every function of the light: its own uniforms' declarations that a `head` reads. */
    decls: string;
    head: string;
    gate: string;
    tail: string;
    flags: Pick<Light, "emits" | "dome">;
    /** The light's colour from the ramp in place of the key's kelvin x tint x level (the sun's `hue`). Read on every resolve. */
    colour?: (ramp: Ramp) => number[];
};
/** The key's light, or the sun's when `extra` says so: one GLSL path, so the key's own source does not change. */
export declare function directional(opts: KeyOptions, declared: KeyOptions, extra: DirectionalExtra | null): Light;
