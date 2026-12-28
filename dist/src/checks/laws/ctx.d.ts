import { type Vec3 } from "../../engine/palette.ts";
import { type StudioPanel } from "../../engine/lights/studio.ts";
import { type Law } from "../../engine/types.ts";
import type { PageHandle } from "../harness.ts";
import { type ThresholdName } from "../threshold.ts";
import type { CheckOpts, CheckStatus, Scheme, Target } from "../types.ts";
import type { LawCamera } from "./view.ts";
/** The time every law reads the page at, frozen. */
export declare const RELIGHT_T = 2;
/**
 * The fewest frame pixels a set needs before a law judges it. Builder (Phase 2, the iridescence law's GROOVE_MIN_PX):
 * 400 px leave at least about 200 in each half of a set, so the film grain and the finish's grain (zero-mean, a few
 * pixels across) average out of a set's mean; a smaller set is partial, never a pass or a fail.
 */
export declare const MIN_SET_PX = 400;
/** One light as `__paint.lights()` reports it. */
export type LightInfo = {
    id: string;
    laws: Law[];
    props: Record<string, unknown>;
    level?: number;
    region?: {
        at: [number, number];
        radius: number;
    };
    surround?: true;
    dome?: true;
    inAir?: true;
};
/** What a law can say: a law that throws does not return, so it never says `crashed` (the gate does). */
export type LawStatus = Exclude<CheckStatus, "crashed">;
/**
 * One named part of a law's verdict (the sky law's (a), (b), (c)): its tag, status, text, and the thresholds it is judged
 * by, by name (`lawVerdict` sets them). The highlight law defers to the sky law's `c` parts (relight.ts `CAMERA_MAPS.highlight`).
 */
export type LawPart = {
    tag: string;
    status: LawStatus;
    text: string;
    limits?: readonly string[];
    strip?: true;
};
/** One law's verdict. `parts`: its named parts, for a law that has more than one test; a law with none, or one that could not read the page, leaves it out. */
export type LawResult = {
    status: LawStatus;
    line: string;
    measured: Record<string, number>;
    parts?: LawPart[];
};
/** A status as a verdict line says it. */
export declare const WORD: Record<LawStatus, string>;
/**
 * A law's verdict from its parts: a fail outranks a partial, which outranks a pass. The line names each part, with its
 * word when it is not a pass. `limits` names the thresholds each tag is judged by. `reading` is what the parts were judged
 * on: a pass it does not carry is partial (measured.ts `onlyMeasured`; `answers` names the paths where 0, NaN or an empty
 * list is an answer), and so is a verdict with every part skipped. `note` goes before the parts; `atBest: "partial"`
 * holds back a pass the reading cannot support.
 */
export declare function lawVerdict(law: Law, parts: LawPart[], measured: Record<string, number>, limits: Record<string, readonly string[]>, reading: object, o?: {
    note?: string;
    atBest?: "partial" | undefined;
    answers?: RegExp;
}): LawResult;
/** One material as the laws read it. */
export type LawMaterial = {
    id: string;
    laws: Law[];
    grating?: true;
    film?: {
        range: [number, number];
        ior: number;
        base: "metal" | "dielectric";
    };
    transmit?: true;
};
/**
 * What a law reads a page through. `mats`: the page's materials by slot as the laws read them: each with its declared
 * laws, and a custom material's implied ones added (relight's `customMaterials`); unset, a law reads
 * `__paint.materials()` itself. `partsChanged`: a law changed a material or a field (`setMaterial`, `setField`), so
 * restore() puts them back. `camera`: the page's camera once a law has read it (view.ts `lawCamera`). `off`: the light
 * terms the law reads without (`LAW_TERMS`), which restore() keeps off. `t`: the time the page was
 * opened at, when a reading sets it (`lawSchemeReading`); a law that reads the page's time off it takes `c.t ?? RELIGHT_T`.
 * `turn`: the light the law reads now, when it is read for each light of a kind (`eachLight`), and `levels`: the level each
 * light of the kind is read at then, by index, which restore() keeps.
 */
export type Ctx = {
    h: PageHandle;
    target: Target;
    lights: LightInfo[];
    th: (n: ThresholdName) => number;
    mats?: LawMaterial[];
    partsChanged?: boolean;
    camera?: LawCamera;
    off?: readonly LightTerm[];
    t?: number;
    done?: Partial<Record<Law, LawResult>>;
    turn?: number;
    levels?: ReadonlyMap<number, number>;
};
/** A value as the source text a hook call takes. */
export declare const json: (v: unknown) => string;
/** A colour as OKLab (a / L, b / L): the chromaticity, which a brighter or dimmer copy of the colour keeps. */
export type Ab = [number, number];
/** The finish's shoulder starts here (finish.ts `_shoulder`, knee 0.8 linear): over it a frame is no longer linear light. */
export declare const SHOULDER_KNEE = 0.8;
/** The same knee as an 8-bit sRGB code: 0.8 encodes to 0.906, code 231 (231 itself decodes to 0.799, just under it). */
export declare const KNEE_8BIT = 231;
export { LIN8, srgb8ToLinear } from "../image.ts";
/** What `restore` needs: the page, its lights as declared (for an engine copy from before `setLight(i, null)`), what a law reads without, and whether a law changed a material or a field. */
export type RestoreCtx = Pick<Ctx, "h" | "partsChanged" | "off" | "levels"> & {
    lights?: LightInfo[];
};
/**
 * Every law but the halo reads a light's surface light with the halo off (Task 27 driver ruling): each light in the air
 * (`inAir`, a lamp with `scatter`) is set to `scatter: null`, as the falloff and highlight reads set `specular: 0`. The
 * halo is light in the air, not on the surface: it shines every way round the bulb, so a lamp-on minus lamp-off frame
 * would carry it outside the cone and into the inverse-square fit. The halo law alone reads it (`LAW_TERMS`). The laws
 * go through `airRule`; this is for a second page a law opens itself (the footprint law's reference).
 */
export declare const airLightsOff: (c: Pick<Ctx, "h"> & {
    lights?: LightInfo[];
}) => Promise<void>;
/**
 * The light on a frame that is not the surface answering its own light: `halo` (a lamp's `scatter`, light in the air),
 * `haze` (the page's `air`, which mixes the sky in by distance) and `gobo` (a pattern a light throws).
 */
export type LightTerm = "halo" | "haze" | "gobo";
/**
 * Which of those terms each law reads with (true) or without (false). `airRule` applies the row before the law reads and
 * restore() keeps it, so no law switches one off by hand. A new law does not compile without its row, and a new term
 * does not compile until every law has answered for it. The rulings:
 * - halo: on for the halo law alone (Task 27 driver ruling).
 * - haze: off where a law fits the light a surface sends back (falloff, tint, shadow, mirror): the haze takes a share of
 *   that light which grows with distance, so a correct lamp read through it fits a wrong power. On for relief, which
 *   asks whether the frame as drawn shows the sheet, for the laws of the sky and the air, and for the laws that read
 *   under the ortho camera, where no haze is drawn.
 * - gobo: off for relief, highlight and shadow, which measure the surface and not the pattern's slide (spec 18).
 */
export declare const LAW_TERMS: Record<Law, Record<LightTerm, boolean>>;
/** The terms `law` reads without. */
export declare const termsOff: (law: Law) => LightTerm[];
/**
 * The light terms for `law` on `c`, before it reads: its `LAW_TERMS` row, the rest as declared. One helper for both paths a law is read by: the gate's (relight.ts `LAWS`) and the direct one
 * (`lawSchemeReading`, scripts/measure.mjs), so a direct reading of a surface law on a page with a halo reads the
 * surface alone, as the gate does (Task 29 ruling 0).
 */
export declare function airRule(law: Law, c: Ctx): Promise<void>;
/**
 * One law's reading on `target` opened in `scheme` at `t` (default RELIGHT_T), text hidden, under the air rule
 * (`airRule`), with no limit in use: the direct path each `<law>SchemeReading` takes (the gap rule's readings,
 * scripts/measure.mjs), which does not go through relight.ts `LAWS`. `read` gets the context and the open page.
 */
export declare function lawSchemeReading<R>(law: Law, target: Target, opts: CheckOpts, scheme: Scheme, read: (c: Ctx) => Promise<R>, t?: number): Promise<R>;
/** Puts light `j` back as declared (`setLight(j, null)`), with the terms the law reads without kept off. */
export declare const lightBack: (c: RestoreCtx, j: number) => Promise<void>;
/**
 * Puts the page back after a law: every light, material and field the hook changed to the part the page declared
 * (`__paint.setLight(i, null)`, `setMaterial(i, null)`, `setField(i, null)`), so a prop a law added that the page never
 * declared (the sky's `fill`) goes too. An engine copy from before Phase 4 (no `setMaterial`, so no put-back of lights
 * either) gets each light's declared props laid back over instead, from `c.lights`.
 */
export declare const restore: (c: RestoreCtx) => Promise<void>;
/** Rebuilds material `i` with `props` laid over its own (`__paint.setMaterial`), as a law that switches one term off; restore() puts it back. */
export declare const setMaterial: (c: RestoreCtx, i: number, props: Record<string, unknown>) => Promise<void>;
/** Rebuilds field `i` with `props` laid over its own (`__paint.setField`: that field is made again); restore() puts it back. */
export declare const setField: (c: RestoreCtx, i: number, props: Record<string, unknown>) => Promise<void>;
/**
 * The lights with one of `ids` that are on, on the front of the sheet, by index. A light behind it (`behind`) declares the
 * transmit law alone and lights nothing on the front, so no other law may read it (`litBehind` picks those).
 */
export declare const allOf: (c: Pick<Ctx, "lights">, ids: readonly string[]) => number[];
/** The first of them, or the one whose turn it is (`eachLight`). */
export declare const firstOf: (c: Pick<Ctx, "lights" | "turn">, ids: readonly string[]) => number;
/** The lights behind the sheet that are on, by index. A light behind at level 0 lights nothing, so no law judges it. */
export declare const litBehind: (c: Pick<Ctx, "lights">) => number[];
/** The index of the ember light, if it is on. */
export declare const emberLight: (c: Pick<Ctx, "lights">) => number;
/** The lights that declare tint and are on (a glow on the front, or an ember), by index. */
export declare const tintLights: (c: Pick<Ctx, "lights">) => number[];
/** The first of them, or the one whose turn it is (`eachLight`). */
export declare const tintLight: (c: Pick<Ctx, "lights" | "turn">) => number;
/** The index of the first light that casts a shadow (has a `shadow` option) and is on. */
export declare const shadowLight: (c: Pick<Ctx, "lights">) => number;
/**
 * A law that reads one light, read for every light of its kind that is on (`lights`), each in its turn: reading only the
 * first would let an honest light in slot 0 hide a wrong one behind it. The worst verdict decides, and the line names
 * each light. The first light keeps the law's own measured keys; a later one's carry its index (`falloff.exponent.2`).
 * Each is read at the level of the brightest of them, with the others at 0: a law judges what a light does, not how bright
 * the page has it, and a dim fill light at its own level is under what a frame resolves. One light, or none, is the law's own result unchanged.
 */
export declare function eachLight(c: Ctx, lights: number[], law: (c: Ctx) => Promise<LawResult>): Promise<LawResult>;
/** The index of the first surround (`lights.sky`) that is on. */
export declare const surroundLight: (c: Pick<Ctx, "lights">) => number;
/**
 * The rotation that turns the surface for a tilt [a, b] in degrees, as REFERENCE.md documents the tilt (Task 16): b
 * about the horizontal axis (the top goes away), then a about the vertical one (the right side goes away), so the flat
 * card's normal +z turns to (sin a cos b, sin b, cos a cos b); the eye stays at +z. Rows of the 3 x 3 matrix, in the
 * sheet's frame (x right, y up, z toward the viewer). Written here from that contract, not imported from the engine.
 */
export declare function turnOfTilt([a, b]: [number, number]): number[][];
/**
 * Where a studio panel's reflection moves on a flat card between two tilts (Phase 4 Task 32, ruling 6): the oracle for
 * the `reflect` law's (a). Exact, from `panelPixel` (lights/studio.ts): the panel's centre shows where the card's
 * mirror ray meets it, with the card's normal at each tilt from `turnOfTilt` (the tilt's contract) and the eye at +z
 * (the ortho camera); the move is the pixel at tilt B minus the pixel at tilt A, frame px (x right, y down). Null when
 * the centre is off the sheet at either tilt.
 *   How this compares to the plan's "twice the tilt's angle projected on the sheet". The panel's centre C = D d (D the
 * studio's distance, d its unit direction) shows at the sheet point p = D (d_xy - d_z r_xy / r_z), r the mirror ray, so
 * p is exactly D times a function of the tilt, and the move is D d_z (r_xy / r_z at A minus at B). The mirror ray of the
 * eye's +z in a normal turned by a about one axis turns by exactly 2a, so r_xy / r_z = tan 2a along that axis: for small
 * tilts the move is 2 x (the tilt's change in radians) x D d_z, the plan's wording, against the tilt (the image slides
 * the other way). That is the panel-at-infinity limit: as D grows, only tilts within about 1 / D of the panel's own
 * mirror tilt keep its image on the sheet, so the tilts that show it shrink to small ones and the exact move tends to
 * the plan's form (test/unit/reflect.test.ts holds it at D = 1000). At the reflect page's distance the two differ by
 * the tangent's curvature and by d_z, so the law reads this exact form.
 */
export declare function mirrorShift(tiltA: [number, number], tiltB: [number, number], geometry: {
    panel: Pick<StudioPanel, "dir">;
    distance: number;
    w: number;
    h: number;
}): [number, number] | null;
/**
 * The page's palette tokens and their colours now, as the engine reads them (each token's computed colour, parsed as
 * `fromPage` parses it), in the order [ground, ink, ...accents (up to 3)]; or the names left unset. The names come from
 * `__paint.tokens()`, else the bar's palette, else the kit's default names.
 */
export declare function tokenColours(c: Pick<Ctx, "h" | "target">): Promise<{
    names: string[];
    colours: Vec3[];
    css: string[];
    named: Record<string, Vec3>;
    namedNames: Record<string, string>;
    namedCss: Record<string, string>;
} | {
    unset: string[];
}>;
/** Every token a law's swap may touch: the ramp's custom properties, then the named ones (`tokenColours`'s `names` and `namedNames`). */
export declare const allTokenNames: (tok: {
    names: string[];
    namedNames: Record<string, string>;
}) => string[];
/** Sets each token to its value in `inline` (the page's inline style before a law's swap), or removes it where it had none, and re-reads the palette. */
export declare function putTokensBack(c: Pick<Ctx, "h">, names: string[], inline: string[]): Promise<void>;
/** The page's inline style value of each token now ("" where it has none), so `putTokensBack` can restore it. */
export declare const inlineTokens: (c: Pick<Ctx, "h">, names: string[]) => Promise<string[]>;
/** A palette token as a custom property name: `var(--x)` becomes `--x`. */
export declare const tokenName: (t: string) => string;
/** The line part that names palette tokens a page leaves unset. */
export declare const unsetLine: (unset: string[]) => string;
/** The least-squares line of y on x, and the means. */
export declare function fitLine(x: ArrayLike<number>, y: ArrayLike<number>): {
    a: number;
    b: number;
    meanX: number;
    meanY: number;
    spread: number;
};
/**
 * The shift d (px, x right, y down) at the peak of the cross-correlation of two w x h maps, so that b is a moved by d.
 * Used by the gobo law, which reads how far a pattern slides when the light moves (Phase 4 Task 8).
 * The correlation is normalized over the overlap (`corrAt`): each map less its own mean there, over its own spread
 * there. A plain sum of products leans toward small shifts on a pattern with a wide flat part (the wall round a
 * window): that part's product with itself grows with the overlap (Task 8 part B's first reading, 4 to 7 px short of
 * the oracle's slide on test/pages/gobo). Searched over |dx| <= maxDx, |dy| <= maxDy on a COARSE x COARSE box-averaged copy, then at full
 * resolution within FINE px of that peak, then to a fraction of a pixel by a parabola through the peak and its two
 * neighbours on each axis. Off the read set a map should hold its mean (the law puts 0 in a zero-mean map).
 */
export declare function peakShift(a: Float32Array, b: Float32Array, w: number, h: number, maxDx: number, maxDy: number): [number, number];
/**
 * The directional lights a key-reading law moves (Phase 4 Task 25): `lights.key`, and `lights.sun`, a key of its own kind
 * (the same GLSL, props and test positions, lights/sun.ts). relief, highlight, iridescence and the film branch read the
 * first of them that is on, in page order.
 */
export declare const KEY_KINDS: readonly string[];
export declare const shot: (c: Ctx) => Promise<import("../harness.ts").Rgba>;
/** The materials as the laws read them: `c.mats` (custom materials' implied laws added) or the page's own report. */
export declare const materialsOf: (c: Ctx) => Promise<LawMaterial[]>;
