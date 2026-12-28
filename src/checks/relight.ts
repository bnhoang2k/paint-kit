// relight: light behaves like light. Every law the page is held to is tested: the laws in `bar.laws`, every law each
// material and light on the page declares (`__paint.laws()`, kit and custom alike), and the laws a custom material
// implies (laws/custom.ts). bar.json can add a law (burn, which no part declares) but never drop one a part
// declares: a foil card whose bar.json left out the foil's highlight was never held to it. Each is tested on the
// page frozen at t = 2 and the page's seed. Lights move only through `moveLight(i, 0 | 1)`; a light is switched
// off with `setLight(i, { level: 0 })`, and every light is put back to the light the page declared after each law
// (`setLight(i, null)`, so a prop a law added goes too; src/checks/laws/ctx.ts `restore`). A law switches
// a material's or a field's term off through `setMaterial` and `setField` (the hook's setters), and restore() puts every
// one it changed back to the part the page declared.
// Frames are taken with the page's text hidden, at the target's view (`viewOf`: the bar's `view`, else 960 x 600),
// dpr 1. Every law runs twice, on the page opened in the light and then the dark colour scheme
// (`prefers-color-scheme`), as banding-grain reads both: a palette can light its relief in one scheme and lose it in
// the other (bars 03, 05 and 06 did, Phase 2 Task 1). The line names the failing scheme first (`joinSchemes`), and
// every measured key carries its scheme, `relief.diff.light`, `relief.diff.dark`. `checkScheme` runs one scheme
// alone; detail uses it to read relight at detail 0 in the scheme it is reading.
//
// Each law is in its own file under src/checks/laws/, with its rules at the top of that file. This file holds the table of
// them, the camera rule each is read under, and the check that runs them.
import type { Law } from "../engine/types.ts";
import { joinSchemes, worst } from "./combine.ts";
import { hasHook, hideText, open } from "./frames.ts";
import type { PageHandle } from "./harness.ts";
import { absorb } from "./laws/absorb.ts";
import { bounce } from "./laws/bounce.ts";
import { burn } from "./laws/burn.ts";
import { caustic } from "./laws/caustic.ts";
import { conserve } from "./laws/conserve.ts";
import { airRule, allOf, type Ctx, eachLight, KEY_KINDS, type LawResult, type LightInfo, RELIGHT_T, restore, tintLights } from "./laws/ctx.ts";
import { customMaterials } from "./laws/custom.ts";
import { falloff } from "./laws/falloff.ts";
import { fill } from "./laws/fill.ts";
import { footprint as footprintLaw } from "./laws/footprint.ts";
import { gobo } from "./laws/gobo.ts";
import { halo } from "./laws/halo.ts";
import { haze } from "./laws/haze.ts";
import { headroom } from "./laws/headroom.ts";
import { highlight } from "./laws/highlight.ts";
import { iridescence } from "./laws/iridescence.ts";
import { mirror } from "./laws/mirror.ts";
import { ocean } from "./laws/ocean.ts";
import { reflect } from "./laws/reflect.ts";
import { relief } from "./laws/relief.ts";
import { shadow } from "./laws/shadow.ts";
import { highlightFromSky, sky } from "./laws/sky.ts";
import { tint } from "./laws/tint.ts";
import { transmit } from "./laws/transmit.ts";
import { cameraVerdict, lawCamera, needsVerdict } from "./laws/view.ts";
import { threshold } from "./threshold.ts";
import { type Check, type CheckOpts, type CheckStatus, type LawOutcome, type Scheme, type SchemePart, SCHEMES, type Target } from "./types.ts";

const NAME = "relight";

/**
 * Every law's reading by name, before its camera rule and the air rule. Exported for the direct path's test of the air
 * rule (a law read through ctx.ts `lawSchemeReading`, Task 29 ruling 0); the gate reads `LAWS`.
 */
export const READS: Record<Law, (c: Ctx) => Promise<LawResult>> = { relief, falloff, highlight, tint, caustic, transmit, shadow, iridescence, burn, fill, bounce, gobo, absorb, mirror, headroom, sky, haze, halo, footprint: footprintLaw, reflect, ocean, conserve };

/** The keys that declare a highlight: one with `specular: 0` (a soft fill) gives none, so it is read only when there is no other. */
function glossKeys(c: Ctx): number[] {
  const keys = allOf(c, KEY_KINDS);
  const gloss = keys.filter((i) => c.lights[i]!.props["specular"] !== 0);
  return gloss.length ? gloss : keys;
}

/**
 * The laws that read one light at a time, with the lights each must hold for (`eachLight`). Transmit and halo take every
 * light themselves; fill, bounce, gobo and shadow read what one light does to another's, so they name their own.
 */
const TURNS: Partial<Record<Law, (c: Ctx) => number[]>> = {
  falloff: (c) => allOf(c, ["lamp"]),
  highlight: glossKeys,
  iridescence: glossKeys,
  caustic: (c) => allOf(c, ["throughWater"]),
  tint: tintLights,
};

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
export type CameraRule = null | "mapped" | { sheet: string } | { maps: string; deferTo?: "sky" } | { needs: string };

export const CAMERA_MAPS: Record<Law, CameraRule> = {
  relief: { sheet: "the frame pixels whose ray meets the sheet (relief has nothing to light in the sky, where the sun's disc and glow move)" },
  headroom: null,
  falloff: "mapped",
  tint: "mapped",
  shadow: "mapped",
  mirror: "mapped",
  highlight: { maps: "each frame pixel to the sheet texel under it (the material slot, coverage and ink the highlight is read on)", deferTo: "sky" },
  caustic: { maps: "each frame pixel to the sheet texel under it (the slot and coverage of the water the caustic is read on)" },
  transmit: { maps: "each frame pixel to the sheet texel under it (the glass and paper slots) and each light's place on the page" },
  iridescence: { maps: "each frame pixel to the sheet texel under it (the grooves, the film and the slots the shift is read on)" },
  burn: { maps: "each frame pixel to the sheet texel under it (the burned share and the front the scorch and ember are read by)" },
  fill: { maps: "each frame pixel to the sheet texel under it (the height whose normal the fill is read against)" },
  bounce: { maps: "each frame pixel to the sheet texel under it (the height whose normal the bounce is read against)" },
  gobo: { maps: "each frame pixel to the sheet texel under it (the slot and coverage the pattern's slide is read on)" },
  absorb: { maps: "each depth grid point to the frame pixel at its centre (the depth the absorption is fitted on)" },
  sky: { needs: "rays that miss the sheet's plane (the visible sky above the horizon)" },
  haze: { needs: "rays whose distance to the plane differs from pixel to pixel (the haze fades by distance, and under the ortho camera every pixel is the same distance away, so no haze is drawn)" },
  // Task 27 ruling 5: the profile is fitted to the ortho ray's closed form; a camera ray's h, b and t differ per pixel.
  halo: { maps: "each frame pixel to its point on the sheet and its ray to the bulb (the profile is fitted to the ortho ray's closed form, t infinite; a camera's ray has its own h, b and t at each pixel)" },
  // Task 28 part C: under the ortho camera every pixel's footprint is one texel, so nothing is filtered (spec Behavior 30).
  footprint: { needs: "pixels whose footprint on the plane differs and grows with distance (under the ortho camera every pixel covers one texel, so nothing is filtered)" },
  // Task 32 part B: mirrorShift predicts the move with the ortho eye at +z, and the read set is each pixel's texel.
  reflect: { maps: "each frame pixel to the sheet texel under it (the glossy slots, coverage, ink and grooves) and the panel's image to the ortho eye's mirror ray (mirrorShift)" },
  // Task 38: (a) and (c) read the sea through the probe in sheet units, (b) compares whole frames; a host camera reads partial.
  ocean: "mapped",
  // Phase 4 Task 3: the law reads the engine's sky through the probe pass, not a frame, so no camera changes what it reads.
  conserve: null,
};

/** Every law's function by name, each under its camera rule (`CAMERA_MAPS`). Exported for a test that runs one law on a page it opens itself (the host page's copies, test/pages/host/quality.test.ts). */
export const LAWS: Record<Law, (c: Ctx) => Promise<LawResult>> = Object.fromEntries(
  (Object.keys(READS) as Law[]).map((law) => {
    const maps = CAMERA_MAPS[law];
    // The air rule (ctx.ts `airRule`): the halo off for every law but the halo law, the same helper the direct path takes.
    const read = (c: Ctx) =>
      eachLight(c, TURNS[law]?.(c) ?? [], async (c) => {
        await airRule(law, c);
        return READS[law](c);
      });
    if (maps === null || maps === "mapped" || "sheet" in maps) return [law, read];
    if ("needs" in maps) return [law, async (c: Ctx) => needsVerdict(law, maps.needs, await lawCamera(c)) ?? read(c)];
    return [
      law,
      async (c: Ctx) => {
        const cam = await lawCamera(c);
        if (maps.deferTo === "sky" && cam.kind === "perspective") {
          const judged = highlightFromSky(c.done?.sky);
          if (judged) return judged;
        }
        return cameraVerdict(law, maps.maps, cam) ?? read(c);
      },
    ];
  }),
) as Record<Law, (c: Ctx) => Promise<LawResult>>;

const NO_HOOK = "the page has no window.__paint hook, so its lights cannot be moved";

/**
 * relight in one colour scheme: every declared law on the page opened in `scheme`. `noHook` when it has no hook.
 * `only` reads just those laws instead (a page test of one law; the gate passes `--laws` as it).
 * `page` is a page the caller already opened as this would open it (the same view, seed, t, detail and scheme) and left
 * in its opened state; it is read in place and left open for the caller to close. The detail check passes the page it
 * read its shares on, set back to detail 0 with its finish and ink put back (src/checks/detail.ts).
 */
export async function checkScheme(target: Target, opts: CheckOpts, scheme: Scheme, only?: readonly Law[], page?: PageHandle): Promise<SchemePart & { noHook?: true }> {
  const h = page ?? (await open(target, opts, { t: RELIGHT_T, dark: scheme === "dark", hold: true }));
  try {
    if (!(await hasHook(h))) return { scheme, status: "partial", line: NO_HOOK, measured: {}, noHook: true };
    await hideText(h);
    const lights = await h.hook<LightInfo[]>("__paint.lights()");
    const ctx: Ctx = { h, target, lights, th: (n) => threshold(n, target.bar) };
    // A run of some laws alone (`only`: a page test, or the gate with `--laws`, whose line says it is a part) reads no custom material.
    const custom = only ? null : await customMaterials(ctx);
    if (custom) ctx.mats = custom.mats;
    // bar.json's laws first, then every law a part declares, then a custom material's implied ones.
    // A view declares its own laws (bar.json `views`); the default view's are the bar's.
    const declared = only ?? [...(target.view?.laws ?? target.bar?.laws ?? []), ...(await h.hook<Law[]>("__paint.laws()"))];
    const laws = [...new Set<Law>([...declared, ...(custom?.laws ?? [])])];
    const results: LawResult[] = custom?.result ? [custom.result] : [];
    // A law that takes another's part (`CAMERA_MAPS.highlight`'s `deferTo`) runs after it; the lines keep the declared order.
    ctx.done = {};
    const after = (law: Law) => {
      const rule = CAMERA_MAPS[law];
      return rule !== null && typeof rule === "object" && "deferTo" in rule && rule.deferTo && laws.includes(rule.deferTo) ? rule.deferTo : null;
    };
    const order = [...laws.filter((l) => !after(l)), ...laws.filter((l) => after(l))];
    for (const law of order) {
      ctx.done[law] = await LAWS[law](ctx);
      await restore(ctx);
    }
    for (const law of laws) results.push(ctx.done[law]!);
    if (!laws.length) return { scheme, status: custom?.result?.status === "fail" ? "fail" : "partial", line: [custom?.result?.line, "the page declares no laws"].filter(Boolean).join("; "), measured: custom?.result?.measured ?? {} };
    const status: CheckStatus = worst(results.map((r) => r.status));
    const measured = Object.assign({}, ...results.map((r) => r.measured)) as Record<string, number>;
    const outcome = (law: LawOutcome["law"], r: LawResult): LawOutcome => ({ law, status: r.status, line: r.line, parts: (r.parts ?? []).map(({ strip: _strip, ...p }) => p), scheme });
    const outcomes = [...(custom?.result ? [outcome("custom", custom.result)] : []), ...laws.map((law) => outcome(law, ctx.done![law]!))];
    return { scheme, status, line: results.map((r) => r.line).join("; "), measured, laws: outcomes };
  } finally {
    if (!page) await h.close();
  }
}

/** The scheme runner `makeCheck` calls per scheme: `checkScheme`, or a fake in a unit test of what `check` hands it. */
export type SchemeRunner = typeof checkScheme;

export const makeCheck = (run: SchemeRunner): Check => async (target, opts) => {
  const parts: SchemePart[] = [];
  // `opts.schemes` and `opts.laws` narrow the run (the gate names that in its subset text).
  for (const scheme of SCHEMES.filter((x) => opts.schemes === undefined || opts.schemes.includes(x))) {
    const part = await run(target, opts, scheme, opts.laws);
    // No hook is a fact about the page, not a scheme: say it once.
    if (part.noHook) return { name: NAME, status: "partial", line: `${NAME}: ${NO_HOOK}`, measured: {} };
    parts.push(part);
  }
  return joinSchemes(NAME, parts);
};

export const check: Check = makeCheck(checkScheme);
