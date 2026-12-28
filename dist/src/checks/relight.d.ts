import type { Law } from "../engine/types.ts";
import type { PageHandle } from "./harness.ts";
import { type Ctx, type LawResult } from "./laws/ctx.ts";
import { type Check, type CheckOpts, type Scheme, type SchemePart, type Target } from "./types.ts";
/**
 * Every law's reading by name, before its camera rule and the air rule. Exported for the direct path's test of the air
 * rule (a law read through ctx.ts `lawSchemeReading`, Task 29 ruling 0); the gate reads `LAWS`.
 */
export declare const READS: Record<Law, (c: Ctx) => Promise<LawResult>>;
/**
 * Each law under a camera (Task 23, spec Behavior 45: a law never passes unread under a camera). `null`: the law reads
 * whole frames, or the same pixel in two frames, and maps no sheet point to a pixel, so a camera changes nothing it
 * reads (headroom); `{ sheet }`: the law reads whole frames under the ortho camera and a host camera, and under a
 * perspective camera only the frame pixels `sheet` names, whose rays meet the sheet (relief, Task 25 part B round 2:
 * a sky pixel has no relief but the sun's disc and glow move in it, so the whole frame passes a sheet whose shading is
 * frozen; a host camera's rays are not a Camera the law can follow, so it reads the whole frame there as before);
 * "mapped": the law maps its points through the camera itself (view.ts) and reads partial
 * only under a host camera (falloff, tint, shadow, mirror). Otherwise `{ maps }`, what the law maps from the sheet to
 * the frame one to one: under any camera but the ortho one it reads partial and says so (`cameraVerdict`). `{ needs }`:
 * the law reads only through a perspective camera (`needs` says what for: the sky law's visible sky, which no ortho
 * ray sees), so under the ortho camera or a host camera it reads partial and names the camera (`needsVerdict`; spec,
 * the law table: `sky`, `haze` and `footprint` are not declared under the ortho camera). The rule is a tagged value, so
 * a misspelt marker is a type error, not a description. `deferTo` on a `{ maps }` rule: under a perspective camera the
 * law takes the verdict of the named law's part (c) read in the same run (`highlightFromSky`; the highlight law's glint
 * is the sky law's, and the sky law runs first, `checkScheme`); with no such reading it reads partial as any `{ maps }` law.
 */
export type CameraRule = null | "mapped" | {
    sheet: string;
} | {
    maps: string;
    deferTo?: "sky";
} | {
    needs: string;
};
export declare const CAMERA_MAPS: Record<Law, CameraRule>;
/** Every law's function by name, each under its camera rule (`CAMERA_MAPS`). Exported for a test that runs one law on a page it opens itself (the host page's copies, test/pages/host/quality.test.ts). */
export declare const LAWS: Record<Law, (c: Ctx) => Promise<LawResult>>;
/**
 * relight in one colour scheme: every declared law on the page opened in `scheme`. `noHook` when it has no hook.
 * `only` reads just those laws instead (a page test of one law; the gate passes `--laws` as it).
 * `page` is a page the caller already opened as this would open it (the same view, seed, t, detail and scheme) and left
 * in its opened state; it is read in place and left open for the caller to close. The detail check passes the page it
 * read its shares on, set back to detail 0 with its finish and ink put back (src/checks/detail.ts).
 */
export declare function checkScheme(target: Target, opts: CheckOpts, scheme: Scheme, only?: readonly Law[], page?: PageHandle): Promise<SchemePart & {
    noHook?: true;
}>;
/** The scheme runner `makeCheck` calls per scheme: `checkScheme`, or a fake in a unit test of what `check` hands it. */
export type SchemeRunner = typeof checkScheme;
export declare const makeCheck: (run: SchemeRunner) => Check;
export declare const check: Check;
