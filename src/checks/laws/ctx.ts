// The seam every relight law stands on: the context a law reads a page through, its result, and the helpers that move
// lights, switch terms off and put the page back. Each law's file imports it and never relight.ts, which imports every law,
// so the two never form an import cycle.
import { parseCssColor, type Vec3 } from "../../engine/palette.ts";
import { panelPixel, type StudioPanel } from "../../engine/lights/studio.ts";
import { lightOn, type Law } from "../../engine/types.ts";
import { worst } from "../combine.ts";
import { hideText, open } from "../frames.ts";
import type { PageHandle } from "../harness.ts";
import { onlyMeasured } from "../measured.ts";
import { threshold, type ThresholdName } from "../threshold.ts";
import type { CheckOpts, CheckStatus, Scheme, Target } from "../types.ts";
import type { LawCamera } from "./view.ts";

/** The time every law reads the page at, frozen. */
export const RELIGHT_T = 2;

/**
 * The fewest frame pixels a set needs before a law judges it. Builder (Phase 2, the iridescence law's GROOVE_MIN_PX):
 * 400 px leave at least about 200 in each half of a set, so the film grain and the finish's grain (zero-mean, a few
 * pixels across) average out of a set's mean; a smaller set is partial, never a pass or a fail.
 */
export const MIN_SET_PX = 400;

/** One light as `__paint.lights()` reports it. */
export type LightInfo = { id: string; laws: Law[]; props: Record<string, unknown>; level?: number; region?: { at: [number, number]; radius: number }; surround?: true; dome?: true; inAir?: true };
/** What a law can say: a law that throws does not return, so it never says `crashed` (the gate does). */
export type LawStatus = Exclude<CheckStatus, "crashed">;
/**
 * One named part of a law's verdict (the sky law's (a), (b), (c)): its tag, status, text, and the thresholds it is judged
 * by, by name (`lawVerdict` sets them). The highlight law defers to the sky law's `c` parts (relight.ts `CAMERA_MAPS.highlight`).
 */
export type LawPart = { tag: string; status: LawStatus; text: string; limits?: readonly string[]; strip?: true };
/** One law's verdict. `parts`: its named parts, for a law that has more than one test; a law with none, or one that could not read the page, leaves it out. */
export type LawResult = { status: LawStatus; line: string; measured: Record<string, number>; parts?: LawPart[] };

/** A status as a verdict line says it. */
export const WORD: Record<LawStatus, string> = { pass: "pass", fail: "FAIL", partial: "PARTIAL", skip: "skip" };
/**
 * A law's verdict from its parts: a fail outranks a partial, which outranks a pass. The line names each part, with its
 * word when it is not a pass. `limits` names the thresholds each tag is judged by. `reading` is what the parts were judged
 * on: a pass it does not carry is partial (measured.ts `onlyMeasured`; `answers` names the paths where 0, NaN or an empty
 * list is an answer), and so is a verdict with every part skipped. `note` goes before the parts; `atBest: "partial"`
 * holds back a pass the reading cannot support.
 */
export function lawVerdict(law: Law, parts: LawPart[], measured: Record<string, number>, limits: Record<string, readonly string[]>, reading: object, o: { note?: string; atBest?: "partial" | undefined; answers?: RegExp } = {}): LawResult {
  const judged = worst<LawStatus>([...(o.atBest ? [o.atBest] : []), ...parts.map((p) => p.status)]);
  const status = judged === "skip" ? "partial" : judged;
  const line = `${law} ${WORD[status]} (${o.note ?? ""}${parts.map((p) => `(${p.tag}) ${p.status === "pass" || p.status === "skip" ? "" : `${WORD[p.status]}: `}${p.text}`).join("; ")})`;
  const r: LawResult = { status, line, measured, parts: parts.map((p) => ({ ...p, limits: (limits[p.tag] ?? []).map((n) => `relight.${n}`) })) };
  return onlyMeasured(law, r, reading, o.answers);
}
/** One material as the laws read it. */
export type LawMaterial = { id: string; laws: Law[]; grating?: true; film?: { range: [number, number]; ior: number; base: "metal" | "dielectric" }; transmit?: true };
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
export type Ctx = { h: PageHandle; target: Target; lights: LightInfo[]; th: (n: ThresholdName) => number; mats?: LawMaterial[]; partsChanged?: boolean; camera?: LawCamera; off?: readonly LightTerm[]; t?: number; done?: Partial<Record<Law, LawResult>>; turn?: number; levels?: ReadonlyMap<number, number> };

/** A value as the source text a hook call takes. */
export const json = (v: unknown) => JSON.stringify(v);

/** A colour as OKLab (a / L, b / L): the chromaticity, which a brighter or dimmer copy of the colour keeps. */
export type Ab = [number, number];

/** The finish's shoulder starts here (finish.ts `_shoulder`, knee 0.8 linear): over it a frame is no longer linear light. */
export const SHOULDER_KNEE = 0.8;
/** The same knee as an 8-bit sRGB code: 0.8 encodes to 0.906, code 231 (231 itself decodes to 0.799, just under it). */
export const KNEE_8BIT = 231;
export { LIN8, srgb8ToLinear } from "../image.ts";

/** What `restore` needs: the page, its lights as declared (for an engine copy from before `setLight(i, null)`), what a law reads without, and whether a law changed a material or a field. */
export type RestoreCtx = Pick<Ctx, "h" | "partsChanged" | "off" | "levels"> & { lights?: LightInfo[] };

/**
 * Every law but the halo reads a light's surface light with the halo off (Task 27 driver ruling): each light in the air
 * (`inAir`, a lamp with `scatter`) is set to `scatter: null`, as the falloff and highlight reads set `specular: 0`. The
 * halo is light in the air, not on the surface: it shines every way round the bulb, so a lamp-on minus lamp-off frame
 * would carry it outside the cone and into the inverse-square fit. The halo law alone reads it (`LAW_TERMS`). The laws
 * go through `airRule`; this is for a second page a law opens itself (the footprint law's reference).
 */
export const airLightsOff = async (c: Pick<Ctx, "h"> & { lights?: LightInfo[] }) => {
  for (const [j, l] of (c.lights ?? []).entries()) if (l.inAir) await c.h.hook(`__paint.setLight(${j}, { scatter: null })`);
};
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
export const LAW_TERMS: Record<Law, Record<LightTerm, boolean>> = {
  relief: { halo: false, haze: true, gobo: false },
  falloff: { halo: false, haze: false, gobo: true },
  highlight: { halo: false, haze: true, gobo: false },
  tint: { halo: false, haze: false, gobo: true },
  caustic: { halo: false, haze: true, gobo: true },
  transmit: { halo: false, haze: true, gobo: true },
  shadow: { halo: false, haze: false, gobo: false },
  iridescence: { halo: false, haze: true, gobo: true },
  burn: { halo: false, haze: true, gobo: true },
  fill: { halo: false, haze: true, gobo: true },
  bounce: { halo: false, haze: true, gobo: true },
  gobo: { halo: false, haze: true, gobo: true },
  absorb: { halo: false, haze: true, gobo: true },
  mirror: { halo: false, haze: false, gobo: true },
  headroom: { halo: false, haze: true, gobo: true },
  sky: { halo: false, haze: true, gobo: true },
  haze: { halo: false, haze: true, gobo: true },
  halo: { halo: true, haze: true, gobo: true },
  footprint: { halo: false, haze: true, gobo: true },
  reflect: { halo: false, haze: true, gobo: true },
  ocean: { halo: false, haze: true, gobo: true },
  conserve: { halo: false, haze: true, gobo: true },
};

/** The terms `law` reads without. */
export const termsOff = (law: Law): LightTerm[] => (Object.keys(LAW_TERMS[law]) as LightTerm[]).filter((t) => !LAW_TERMS[law][t]);

/** The props that keep light `j` as the law reads it: its own terms in `c.off` off, and its level while the lights of its kind take turns (`c.levels`). Null when that is as declared. */
const offProps = (c: RestoreCtx, j: number): Record<string, null | number> | null => {
  const l = c.lights?.[j];
  const off = c.off ?? [];
  const props = {
    ...(l?.inAir && off.includes("halo") ? { scatter: null } : {}),
    ...(l?.props["gobo"] && off.includes("gobo") ? { gobo: null } : {}),
    ...(c.levels?.has(j) ? { level: c.levels.get(j)! } : {}),
  };
  return Object.keys(props).length ? props : null;
};

/** Switches off what the law reads without: the terms in `c.off` on each light that carries one; and sets the levels of the lights that take turns. */
async function applyTerms(c: RestoreCtx): Promise<void> {
  for (const j of (c.lights ?? []).keys()) {
    const props = offProps(c, j);
    if (props) await c.h.hook(`__paint.setLight(${j}, ${json(props)})`);
  }
}

/** The page's air held at density 0, or put back as declared. No change on a page with no air. */
const holdHaze = (c: Pick<Ctx, "h">, off: boolean) =>
  c.h.hook(`(() => { const a = __paint.air ? __paint.air() : null; if (a) __paint.setAir(${off ? "{ density: 0, metres: a.metres }" : "null"}); })()`);

/**
 * The light terms for `law` on `c`, before it reads: its `LAW_TERMS` row, the rest as declared. One helper for both paths a law is read by: the gate's (relight.ts `LAWS`) and the direct one
 * (`lawSchemeReading`, scripts/measure.mjs), so a direct reading of a surface law on a page with a halo reads the
 * surface alone, as the gate does (Task 29 ruling 0).
 */
export async function airRule(law: Law, c: Ctx): Promise<void> {
  const was = c.off ?? [];
  c.off = termsOff(law);
  // A term the law before left off (restore() keeps it off) and this one reads is put back first.
  if (was.some((t) => t !== "haze" && !c.off!.includes(t))) await restore(c);
  else await applyTerms(c);
  if (was.includes("haze") !== c.off.includes("haze")) await holdHaze(c, c.off.includes("haze"));
}

/**
 * One law's reading on `target` opened in `scheme` at `t` (default RELIGHT_T), text hidden, under the air rule
 * (`airRule`), with no limit in use: the direct path each `<law>SchemeReading` takes (the gap rule's readings,
 * scripts/measure.mjs), which does not go through relight.ts `LAWS`. `read` gets the context and the open page.
 */
export async function lawSchemeReading<R>(law: Law, target: Target, opts: CheckOpts, scheme: Scheme, read: (c: Ctx) => Promise<R>, t = RELIGHT_T): Promise<R> {
  const h = await open(target, opts, { t, dark: scheme === "dark", hold: true });
  try {
    await hideText(h);
    const lights = await h.hook<LightInfo[]>("__paint.lights()");
    const c: Ctx = { h, target, lights, th: (n) => threshold(n, target.bar), t };
    await airRule(law, c);
    return await read(c);
  } finally {
    await h.close();
  }
}

/** Puts light `j` back as declared (`setLight(j, null)`), with the terms the law reads without kept off. */
export const lightBack = async (c: RestoreCtx, j: number) => {
  await c.h.hook(`__paint.setLight(${j}, null)`);
  const props = offProps(c, j);
  if (props) await c.h.hook(`__paint.setLight(${j}, ${json(props)})`);
};
/**
 * Puts the page back after a law: every light, material and field the hook changed to the part the page declared
 * (`__paint.setLight(i, null)`, `setMaterial(i, null)`, `setField(i, null)`), so a prop a law added that the page never
 * declared (the sky's `fill`) goes too. An engine copy from before Phase 4 (no `setMaterial`, so no put-back of lights
 * either) gets each light's declared props laid back over instead, from `c.lights`.
 */
export const restore = async (c: RestoreCtx) => {
  await c.h.hook(
    `((old) => { if (__paint.setMaterial) __paint.lights().forEach((_, i) => __paint.setLight(i, null)); else old.forEach((p, i) => __paint.setLight(i, p)); })(${json((c.lights ?? []).map((l) => l.props))})`,
  );
  await applyTerms(c);
  if (!c.partsChanged) return;
  await c.h.hook("(() => { const p = __paint.parts(); p.materials.forEach((_, i) => __paint.setMaterial(i, null)); p.fields.forEach((_, i) => __paint.setField(i, null)); })()");
  c.partsChanged = false;
};
/** Rebuilds material `i` with `props` laid over its own (`__paint.setMaterial`), as a law that switches one term off; restore() puts it back. */
export const setMaterial = async (c: RestoreCtx, i: number, props: Record<string, unknown>) => {
  c.partsChanged = true;
  await c.h.hook(`__paint.setMaterial(${i}, ${json(props)})`);
};
/** Rebuilds field `i` with `props` laid over its own (`__paint.setField`: that field is made again); restore() puts it back. */
export const setField = async (c: RestoreCtx, i: number, props: Record<string, unknown>) => {
  c.partsChanged = true;
  await c.h.hook(`__paint.setField(${i}, ${json(props)})`);
};
/**
 * The lights `test` picks that are on, by index. A light whose level as drawn now is exactly 0 declares nothing and is
 * skipped; one with no `level` is never skipped.
 */
const lightsOn = (c: Pick<Ctx, "lights">, test: (l: LightInfo) => boolean): number[] => c.lights.flatMap((l, i) => (test(l) && lightOn(l) ? [i] : []));
/** The first of them, or the one whose turn it is (`Ctx.turn`, which `eachLight` sets); -1 with none. */
const lightNow = (c: Pick<Ctx, "lights" | "turn">, on: number[]): number => (c.turn !== undefined && on.includes(c.turn) ? c.turn : (on[0] ?? -1));
/**
 * The lights with one of `ids` that are on, on the front of the sheet, by index. A light behind it (`behind`) declares the
 * transmit law alone and lights nothing on the front, so no other law may read it (`litBehind` picks those).
 */
export const allOf = (c: Pick<Ctx, "lights">, ids: readonly string[]) => lightsOn(c, (l) => ids.includes(l.id) && l.props["behind"] !== true);
/** The first of them, or the one whose turn it is (`eachLight`). */
export const firstOf = (c: Pick<Ctx, "lights" | "turn">, ids: readonly string[]) => lightNow(c, allOf(c, ids));
/** The lights behind the sheet that are on, by index. A light behind at level 0 lights nothing, so no law judges it. */
export const litBehind = (c: Pick<Ctx, "lights">): number[] => c.lights.flatMap((l, i) => (l.props["behind"] === true && lightOn(l) ? [i] : []));
/** The index of the ember light, if it is on. */
export const emberLight = (c: Pick<Ctx, "lights">) => c.lights.findIndex((l) => l.id === "ember" && lightOn(l));
/** The lights that declare tint and are on (a glow on the front, or an ember), by index. */
export const tintLights = (c: Pick<Ctx, "lights">) => lightsOn(c, (l) => l.laws.includes("tint"));
/** The first of them, or the one whose turn it is (`eachLight`). */
export const tintLight = (c: Pick<Ctx, "lights" | "turn">) => lightNow(c, tintLights(c));
/** The index of the first light that casts a shadow (has a `shadow` option) and is on. */
export const shadowLight = (c: Pick<Ctx, "lights">) => c.lights.findIndex((l) => typeof l.props["shadow"] === "object" && l.props["shadow"] !== null && lightOn(l));

/**
 * A law that reads one light, read for every light of its kind that is on (`lights`), each in its turn: reading only the
 * first would let an honest light in slot 0 hide a wrong one behind it. The worst verdict decides, and the line names
 * each light. The first light keeps the law's own measured keys; a later one's carry its index (`falloff.exponent.2`).
 * Each is read at the level of the brightest of them, with the others at 0: a law judges what a light does, not how bright
 * the page has it, and a dim fill light at its own level is under what a frame resolves. One light, or none, is the law's own result unchanged.
 */
export async function eachLight(c: Ctx, lights: number[], law: (c: Ctx) => Promise<LawResult>): Promise<LawResult> {
  const results: LawResult[] = [];
  const declared = c.lights;
  const levelOf = (i: number) => (typeof declared[i]!.props["level"] === "number" ? declared[i]!.props["level"] : 0);
  const top = Math.max(...lights.map(levelOf));
  try {
    for (const i of lights) {
      c.turn = i;
      if (lights.length > 1) {
        const level = levelOf(i) ? top : null;
        c.levels = new Map(lights.flatMap((j) => (j !== i ? [[j, 0]] : level !== null ? [[j, level]] : [])));
        c.lights = declared.map((l, j) => (j === i && level !== null ? { ...l, props: { ...l.props, level } } : l));
        await restore(c);
      }
      results.push(await law(c));
    }
  } finally {
    c.lights = declared;
    delete c.turn;
    delete c.levels;
  }
  if (!results.length) return law(c);
  if (results.length === 1) return results[0]!;
  return {
    status: worst(results.map((r) => r.status)),
    line: results.map((r, k) => `${c.lights[lights[k]!]!.id} ${lights[k]}: ${r.line}`).join("; "),
    measured: Object.assign({}, ...results.map((r, k) => (k === 0 ? r.measured : Object.fromEntries(Object.entries(r.measured).map(([n, v]) => [`${n}.${lights[k]}`, v]))))),
    ...(results.some((r) => r.parts) ? { parts: results.flatMap((r) => r.parts ?? []) } : {}),
  };
}
/** The index of the first surround (`lights.sky`) that is on. */
export const surroundLight = (c: Pick<Ctx, "lights">) => c.lights.findIndex((l) => l.surround === true && lightOn(l));

/**
 * The rotation that turns the surface for a tilt [a, b] in degrees, as REFERENCE.md documents the tilt (Task 16): b
 * about the horizontal axis (the top goes away), then a about the vertical one (the right side goes away), so the flat
 * card's normal +z turns to (sin a cos b, sin b, cos a cos b); the eye stays at +z. Rows of the 3 x 3 matrix, in the
 * sheet's frame (x right, y up, z toward the viewer). Written here from that contract, not imported from the engine.
 */
export function turnOfTilt([a, b]: [number, number]): number[][] {
  const ra = (a * Math.PI) / 180;
  const rb = (b * Math.PI) / 180;
  const [ca, sa, cb, sb] = [Math.cos(ra), Math.sin(ra), Math.cos(rb), Math.sin(rb)];
  // About the vertical axis by a (z toward +x) after about the horizontal axis by b (z toward +y).
  const ry = [[ca, 0, sa], [0, 1, 0], [-sa, 0, ca]];
  const rx = [[1, 0, 0], [0, cb, sb], [0, -sb, cb]];
  return ry.map((row) => [0, 1, 2].map((j) => row[0]! * rx[0]![j]! + row[1]! * rx[1]![j]! + row[2]! * rx[2]![j]!));
}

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
export function mirrorShift(tiltA: [number, number], tiltB: [number, number], geometry: { panel: Pick<StudioPanel, "dir">; distance: number; w: number; h: number }): [number, number] | null {
  const at = (t: [number, number]) => {
    const T = turnOfTilt(t);
    return panelPixel(geometry.panel, [T[0]![2]!, T[1]![2]!, T[2]![2]!], [0, 0, 1], geometry);
  };
  const a = at(tiltA);
  const b = at(tiltB);
  return a && b ? [b[0] - a[0], b[1] - a[1]] : null;
}

/**
 * The page's palette tokens and their colours now, as the engine reads them (each token's computed colour, parsed as
 * `fromPage` parses it), in the order [ground, ink, ...accents (up to 3)]; or the names left unset. The names come from
 * `__paint.tokens()`, else the bar's palette, else the kit's default names.
 */
export async function tokenColours(c: Pick<Ctx, "h" | "target">): Promise<{ names: string[]; colours: Vec3[]; css: string[]; named: Record<string, Vec3>; namedNames: Record<string, string>; namedCss: Record<string, string> } | { unset: string[] }> {
  const own = await c.h.hook<{ ground: string; ink: string; accents: string[]; named?: Record<string, string> } | null>("__paint.tokens()");
  const pal = own ?? c.target.bar?.palette ?? { ground: "--ground", ink: "--ink", accents: ["--accent"] };
  // The named tokens follow the ramp tokens in the lookup; `named` maps each key to its colour, so a law's ramp can carry them.
  const namedMap = own?.named ?? c.target.bar?.palette.named ?? {};
  const namedKeys = Object.keys(namedMap);
  const rampNames = [pal.ground, pal.ink, ...pal.accents.slice(0, 3)].map(tokenName);
  const names = [...rampNames, ...namedKeys.map((k) => tokenName(namedMap[k]!))];
  const unset = await c.h.hook<string[]>(`${json(names)}.filter((n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim() === "")`);
  if (unset.length) return { unset };
  const css = await c.h.hook<string[]>(
    `${json(names)}.map((n) => { const p = document.createElement("span"); p.style.color = "var(" + n + ")"; document.body.append(p); const v = getComputedStyle(p).color; p.remove(); return v; })`,
  );
  const all = css.map(parseCssColor);
  const n = rampNames.length;
  const by = <T>(a: T[]) => Object.fromEntries(namedKeys.map((k, i) => [k, a[n + i]!]));
  return { names: rampNames, colours: all.slice(0, n), css: css.slice(0, n), named: by(all), namedNames: by(names), namedCss: by(css) };
}

/** Every token a law's swap may touch: the ramp's custom properties, then the named ones (`tokenColours`'s `names` and `namedNames`). */
export const allTokenNames = (tok: { names: string[]; namedNames: Record<string, string> }): string[] => [...tok.names, ...Object.values(tok.namedNames)];

/** Sets each token to its value in `inline` (the page's inline style before a law's swap), or removes it where it had none, and re-reads the palette. */
export async function putTokensBack(c: Pick<Ctx, "h">, names: string[], inline: string[]): Promise<void> {
  await c.h.hook(
    `(() => { const n = ${json(names)}, v = ${json(inline)}; n.forEach((k, i) => (v[i] ? document.documentElement.style.setProperty(k, v[i]) : document.documentElement.style.removeProperty(k))); __paint.setPalette({}); })()`,
  );
}

/** The page's inline style value of each token now ("" where it has none), so `putTokensBack` can restore it. */
export const inlineTokens = (c: Pick<Ctx, "h">, names: string[]) => c.h.hook<string[]>(`${json(names)}.map((n) => document.documentElement.style.getPropertyValue(n))`);

/** A palette token as a custom property name: `var(--x)` becomes `--x`. */
export const tokenName = (t: string) => t.replace(/^var\(\s*/, "").replace(/\s*\)$/, "");
/** The line part that names palette tokens a page leaves unset. */
export const unsetLine = (unset: string[]) => `the palette token${unset.length > 1 ? "s" : ""} ${unset.join(", ")} ${unset.length > 1 ? "are" : "is"} unset`;

/** The least-squares line of y on x, and the means. */
export function fitLine(x: ArrayLike<number>, y: ArrayLike<number>): { a: number; b: number; meanX: number; meanY: number; spread: number } {
  const n = x.length;
  let sx = 0;
  let sy = 0;
  for (let i = 0; i < n; i++) {
    sx += x[i]!;
    sy += y[i]!;
  }
  const mx = n ? sx / n : 0;
  const my = n ? sy / n : 0;
  let sxx = 0;
  let sxy = 0;
  for (let i = 0; i < n; i++) {
    sxx += (x[i]! - mx) ** 2;
    sxy += (x[i]! - mx) * (y[i]! - my);
  }
  const b = sxx > 0 ? sxy / sxx : 0;
  return { a: my - b * mx, b, meanX: mx, meanY: my, spread: n ? Math.sqrt(sxx / n) : 0 };
}

// Normalized cross-correlation of two maps, to read how far a pattern moved (moved here from gobo.ts in Phase 4 Task 12).
/** Summed-area tables of a w x h map and of its square, (w + 1) x (h + 1). */
function areaSums(a: Float32Array, w: number, h: number): { s: Float64Array; q: Float64Array } {
  const s = new Float64Array((w + 1) * (h + 1));
  const q = new Float64Array((w + 1) * (h + 1));
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const v = a[y * w + x]!;
      const i = (y + 1) * (w + 1) + x + 1;
      s[i] = v + s[i - 1]! + s[i - (w + 1)]! - s[i - w - 2]!;
      q[i] = v * v + q[i - 1]! + q[i - (w + 1)]! - q[i - w - 2]!;
    }
  return { s, q };
}

/** The sum of a summed-area table `t` (w + 1 wide) over [x0, x1) x [y0, y1). */
const boxSum = (t: Float64Array, w: number, x0: number, x1: number, y0: number, y1: number) =>
  t[y1 * (w + 1) + x1]! - t[y0 * (w + 1) + x1]! - t[y1 * (w + 1) + x0]! + t[y0 * (w + 1) + x0]!;

type Map2 = { m: Float32Array; w: number; h: number; sums: { s: Float64Array; q: Float64Array } };
const map2 = (m: Float32Array, w: number, h: number): Map2 => ({ m, w, h, sums: areaSums(m, w, h) });

/**
 * The normalized cross-correlation of a and b moved by (dx, dy) over their overlap: a over [x0, x1) x [y0, y1), b over
 * the same box moved by (dx, dy), each less its own mean there and over its own spread there. -Infinity when either is
 * flat on the overlap.
 */
function corrAt(A: Map2, B: Map2, dx: number, dy: number): number {
  const { w, h } = A;
  const x0 = Math.max(0, -dx);
  const x1 = Math.min(w, w - dx);
  const y0 = Math.max(0, -dy);
  const y1 = Math.min(h, h - dy);
  const n = (x1 - x0) * (y1 - y0);
  if (n <= 0) return -Infinity;
  let ab = 0;
  for (let y = y0; y < y1; y++) {
    const ra = y * w;
    const rb = (y + dy) * w + dx;
    for (let x = x0; x < x1; x++) ab += A.m[ra + x]! * B.m[rb + x]!;
  }
  const sa = boxSum(A.sums.s, w, x0, x1, y0, y1);
  const qa = boxSum(A.sums.q, w, x0, x1, y0, y1);
  const sb = boxSum(B.sums.s, w, x0 + dx, x1 + dx, y0 + dy, y1 + dy);
  const qb = boxSum(B.sums.q, w, x0 + dx, x1 + dx, y0 + dy, y1 + dy);
  const va = qa - (sa * sa) / n;
  const vb = qb - (sb * sb) / n;
  return va > 0 && vb > 0 ? (ab - (sa * sb) / n) / Math.sqrt(va * vb) : -Infinity;
}

/** A w x h map box-averaged by k (the last partial row and column dropped). */
function boxDown(a: Float32Array, w: number, h: number, k: number): { m: Float32Array; w: number; h: number } {
  const W = Math.floor(w / k);
  const H = Math.floor(h / k);
  const m = new Float32Array(W * H);
  for (let y = 0; y < H * k; y++) for (let x = 0; x < W * k; x++) m[Math.floor(y / k) * W + Math.floor(x / k)]! += a[y * w + x]!;
  for (let i = 0; i < m.length; i++) m[i]! /= k * k;
  return { m, w: W, h: H };
}

/** The coarse grid `peakShift` searches first, and how far the fine search reaches round its peak (px). */
const COARSE = 8;
const FINE = 10;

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
export function peakShift(a: Float32Array, b: Float32Array, w: number, h: number, maxDx: number, maxDy: number): [number, number] {
  const a0 = boxDown(a, w, h, COARSE);
  const b0 = boxDown(b, w, h, COARSE);
  const A = map2(a0.m, a0.w, a0.h);
  const B = map2(b0.m, b0.w, b0.h);
  const mx = Math.ceil(maxDx / COARSE);
  const my = Math.ceil(maxDy / COARSE);
  let best = -Infinity;
  let cx = 0;
  let cy = 0;
  for (let dy = -my; dy <= my; dy++)
    for (let dx = -mx; dx <= mx; dx++) {
      const s = corrAt(A, B, dx, dy);
      if (s > best) [best, cx, cy] = [s, dx, dy];
    }
  const FA = map2(a, w, h);
  const FB = map2(b, w, h);
  const memo = new Map<string, number>();
  const at = (dx: number, dy: number) => {
    const k = `${dx},${dy}`;
    if (!memo.has(k)) memo.set(k, corrAt(FA, FB, dx, dy));
    return memo.get(k)!;
  };
  best = -Infinity;
  let bx = 0;
  let by = 0;
  for (let dy = cy * COARSE - FINE; dy <= cy * COARSE + FINE; dy++)
    for (let dx = cx * COARSE - FINE; dx <= cx * COARSE + FINE; dx++) {
      const s = at(dx, dy);
      if (s > best) [best, bx, by] = [s, dx, dy];
    }
  const vertex = (l: number, c: number, r: number) => {
    const d = l - 2 * c + r;
    return d < 0 ? Math.max(-0.5, Math.min(0.5, (l - r) / (2 * d))) : 0;
  };
  return [bx + vertex(at(bx - 1, by), best, at(bx + 1, by)), by + vertex(at(bx, by - 1), best, at(bx, by + 1))];
}

/**
 * The directional lights a key-reading law moves (Phase 4 Task 25): `lights.key`, and `lights.sun`, a key of its own kind
 * (the same GLSL, props and test positions, lights/sun.ts). relief, highlight, iridescence and the film branch read the
 * first of them that is on, in page order.
 */
export const KEY_KINDS: readonly string[] = ["key", "sun"];

export const shot = (c: Ctx) => c.h.shot();

/** The materials as the laws read them: `c.mats` (custom materials' implied laws added) or the page's own report. */
export const materialsOf = async (c: Ctx): Promise<LawMaterial[]> => c.mats ?? (await c.h.hook<LawMaterial[]>("__paint.materials()"));
